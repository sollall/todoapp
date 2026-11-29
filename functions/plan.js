// Stripe のサブスクリプションから、有料版の期限（plans/{uid}.until）を決める（Stripe や Firebase に依存しない純粋な関数）
//
//   active・trialing … 今の請求期間の終わり + 猶予（更新の支払いが少し遅れても途切れないように）
//   past_due         … 支払いに失敗して Stripe が再試行している状態。期間はもう次に進んでいるので、
//                      その期間の始まり + 猶予までにする（払っていない期間をまるごと使えないように）
//   それ以外         … canceled・unpaid・incomplete・incomplete_expired・paused は有料版ではない
// 1人が複数のサブスクリプションを持っていたら、いちばん遅い期限を使う。

export const GRACE_MS = 2 * 864e5;       // active・trialing の猶予（2日）
export const PAST_DUE_GRACE_MS = 3 * 864e5;   // past_due の猶予（3日）

// 期間は API のバージョンによって subscription 直下（古い版）か、items の各要素（2025-03-31 以降）にある
function period(sub){
  const items = (sub.items && sub.items.data) || [];
  const ends = items.map(i => i.current_period_end).filter(Number.isFinite);
  const starts = items.map(i => i.current_period_start).filter(Number.isFinite);
  const end = ends.length ? Math.max(...ends) : sub.current_period_end;
  const start = starts.length ? Math.min(...starts) : sub.current_period_start;
  return {start: Number.isFinite(start) ? start * 1000 : null, end: Number.isFinite(end) ? end * 1000 : null};
}

// 1つのサブスクリプションで有料版でいられる期限（ミリ秒）。有料版でなければ null
export function untilOf(sub){
  const p = period(sub);
  if(sub.status === 'active' || sub.status === 'trialing') return p.end == null ? null : p.end + GRACE_MS;
  if(sub.status === 'past_due') return p.start == null ? null : p.start + PAST_DUE_GRACE_MS;
  return null;
}

// その人のすべてのサブスクリプションから期限を決める。どれも有料版でなければ now（＝すぐ期限切れ）
export function planUntil(subs, now = Date.now()){
  const us = subs.map(untilOf).filter(u => u != null);
  return us.length ? Math.max(now, ...us) : now;
}

// まだ続いている（新しく Checkout させると二重に払わせてしまう）サブスクリプションがあるか
export const LIVE = ['active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused'];
export const hasLive = subs => subs.some(s => LIVE.includes(s.status));
