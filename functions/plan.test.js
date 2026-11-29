import test from 'node:test';
import assert from 'node:assert/strict';
import {untilOf, planUntil, hasLive, GRACE_MS, PAST_DUE_GRACE_MS} from './plan.js';

const T = 1_800_000_000;   // 秒
const item = (start, end) => ({items: {data: [{current_period_start: start, current_period_end: end}]}});

test('active は期間の終わり + 猶予', () => {
  assert.equal(untilOf({status: 'active', ...item(T, T + 30 * 86400)}), (T + 30 * 86400) * 1000 + GRACE_MS);
});
test('trialing も有料版', () => {
  assert.equal(untilOf({status: 'trialing', ...item(T, T + 7 * 86400)}), (T + 7 * 86400) * 1000 + GRACE_MS);
});
test('古い API の形（subscription 直下の期間）も読める', () => {
  assert.equal(untilOf({status: 'active', current_period_start: T, current_period_end: T + 100, items: {data: [{}]}}), (T + 100) * 1000 + GRACE_MS);
});
test('past_due は期間の始まり + 猶予（払っていない期間を使えない）', () => {
  assert.equal(untilOf({status: 'past_due', ...item(T, T + 30 * 86400)}), T * 1000 + PAST_DUE_GRACE_MS);
});
test('canceled・unpaid・incomplete などは有料版ではない', () => {
  for(const status of ['canceled', 'unpaid', 'incomplete', 'incomplete_expired', 'paused'])
    assert.equal(untilOf({status, ...item(T, T + 30 * 86400)}), null, status);
});
test('サブスクリプションがなければ今（すぐ期限切れ）', () => {
  assert.equal(planUntil([], 123), 123);
  assert.equal(planUntil([{status: 'canceled', ...item(T, T + 1)}], 123), 123);
});
test('複数あれば遅いほう', () => {
  const a = {status: 'active', ...item(T, T + 10)}, b = {status: 'active', ...item(T, T + 99)};
  assert.equal(planUntil([a, b], 0), (T + 99) * 1000 + GRACE_MS);
});
test('期限が過去になっても now より前にはしない', () => {
  assert.equal(planUntil([{status: 'past_due', ...item(1, 2)}], 5e12), 5e12);
});
test('続いているサブスクリプションがあれば二重に Checkout させない', () => {
  assert.equal(hasLive([{status: 'canceled'}]), false);
  assert.equal(hasLive([{status: 'canceled'}, {status: 'past_due'}]), true);
});
