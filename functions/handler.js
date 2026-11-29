// Stripe の Webhook のイベントを受けて、有料版（plans/{uid}）を付け外しする。
// Firebase や Stripe に直接つながず、db・auth を引数で受け取る（テストしやすくするため）。
//
//   checkout.session.completed / checkout.session.async_payment_succeeded … 支払いが済んだら有料版にする（買い切り）
//   charge.refunded                                                        … 全額返金されたら有料版をやめる
//
// だれの支払いかは、アプリが購入ページの URL に付ける client_reference_id（Firebase の UID）で決める。
// 付いていない・存在しない UID のときは、支払いに使われたメールアドレスのユーザーにする。

// 買い切りの期限。plans/{uid}.until が今より先なら有料版、という決まりをそのまま使う
export const LIFETIME_UNTIL = new Date('2999-12-31T00:00:00Z');

const idOf = v => (v && typeof v === 'object' ? v.id : v) || null;

async function findUser(auth, uid, email){
  if(uid){
    try{ return await auth.getUser(uid); }
    catch(e){ if(e.code !== 'auth/user-not-found' && e.code !== 'auth/invalid-uid') throw e; }
  }
  if(email){
    try{ return await auth.getUserByEmail(email); }
    catch(e){ if(e.code !== 'auth/user-not-found' && e.code !== 'auth/invalid-email') throw e; }
  }
  return null;
}

async function paid(session, {db, auth, paymentLink, log}){
  if(session.mode !== 'payment') return 'ignored: 買い切りの支払いではない';
  // コンビニ払いなどは、あとから async_payment_succeeded で届く
  if(session.payment_status !== 'paid') return 'ignored: まだ支払いが済んでいない';
  if(paymentLink && idOf(session.payment_link) !== paymentLink) return 'ignored: 別の商品の支払い';

  const pi = idOf(session.payment_intent);
  // 支払いの記録は payment_intent の ID で持つ（返金のイベントから引けるように）。金額 0 のときは session の ID
  const payRef = db.doc('payments/' + (pi || session.id));
  const old = await payRef.get();
  if(old.exists && old.get('refunded')) return 'ignored: 返金済みの支払い';

  const email = (((session.customer_details || {}).email) || '').trim().toLowerCase();
  const user = await findUser(auth, session.client_reference_id, email);
  if(!user){
    log.error('Arbo: 支払いに対応するユーザーが見つかりません（手動で有料版にしてください）', {session: session.id, uid: session.client_reference_id || null, email});
    return 'unmatched';
  }
  const now = new Date();
  await payRef.set({uid: user.uid, email: (user.email || email).toLowerCase(), session: session.id, amount: session.amount_total ?? null, currency: session.currency || null, createdAt: now}, {merge: true});
  await db.doc('plans/' + user.uid).set({until: LIFETIME_UNTIL, lifetime: true, email: (user.email || email).toLowerCase(), updatedAt: now}, {merge: true});
  log.info('Arbo: 有料版にしました', {uid: user.uid, session: session.id});
  return 'granted';
}

async function refunded(charge, {db, log}){
  if(!charge.refunded) return 'ignored: 一部だけの返金';
  const pi = idOf(charge.payment_intent);
  if(!pi) return 'ignored: 支払いの ID がない';
  const payRef = db.doc('payments/' + pi);
  const pay = await payRef.get();
  if(!pay.exists) return 'ignored: このアプリの支払いではない';
  const now = new Date();
  await payRef.set({refunded: true, refundedAt: now}, {merge: true});
  const planRef = db.doc('plans/' + pay.get('uid'));
  const plan = await planRef.get();
  // 買い切りで付いた有料版だけをやめる（管理者が手で付けた期限は触らない）
  if(!plan.exists || !plan.get('lifetime')) return 'ignored: 買い切りの有料版ではない';
  await planRef.set({until: new Date(now.getTime() - 1000), lifetime: false, updatedAt: now}, {merge: true});
  log.info('Arbo: 返金されたので有料版をやめました', {uid: pay.get('uid'), paymentIntent: pi});
  return 'revoked';
}

export async function handleEvent(event, deps){
  const obj = event.data.object;
  switch(event.type){
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      return paid(obj, deps);
    case 'charge.refunded':
      return refunded(obj, deps);
    default:
      return 'ignored: ' + event.type;
  }
}
