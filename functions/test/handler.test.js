import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleEvent, LIFETIME_UNTIL } from '../handler.js';

// Firestore と Auth の、テストに必要な分だけのまねもの
function fakes(users = [{uid: 'u1', email: 'Alice@Example.com'}]){
  const store = new Map();
  const db = {
    doc: path => ({
      get: async () => ({exists: store.has(path), get: k => (store.get(path) || {})[k]}),
      set: async (v, o) => { store.set(path, {...(o && o.merge ? store.get(path) : {}), ...v}); },
    }),
  };
  const notFound = () => Object.assign(new Error('no user'), {code: 'auth/user-not-found'});
  const auth = {
    getUser: async uid => users.find(u => u.uid === uid) || (() => { throw notFound(); })(),
    getUserByEmail: async email => users.find(u => u.email.toLowerCase() === email.toLowerCase()) || (() => { throw notFound(); })(),
  };
  const errors = [];
  const log = {info(){}, error: (...a) => errors.push(a)};
  return {store, errors, deps: {db, auth, log, paymentLink: ''}};
}
const session = over => ({type: 'checkout.session.completed', data: {object: {
  id: 'cs_1', mode: 'payment', payment_status: 'paid', payment_intent: 'pi_1', payment_link: 'plink_1',
  client_reference_id: 'u1', customer_details: {email: 'payer@example.com'}, amount_total: 500, currency: 'jpy', ...over}}});
const refund = over => ({type: 'charge.refunded', data: {object: {id: 'ch_1', refunded: true, payment_intent: 'pi_1', ...over}}});
const isPro = (store, uid) => { const p = store.get('plans/' + uid); return !!p && p.until > new Date(); };

test('支払いが済むと、client_reference_id のユーザーが買い切りの有料版になる', async () => {
  const f = fakes();
  assert.equal(await handleEvent(session(), f.deps), 'granted');
  const plan = f.store.get('plans/u1');
  assert.equal(plan.until, LIFETIME_UNTIL);
  assert.equal(plan.lifetime, true);
  assert.equal(plan.email, 'alice@example.com');
  assert.equal(f.store.get('payments/pi_1').uid, 'u1');
});

test('同じイベントが2回届いても結果は同じ', async () => {
  const f = fakes();
  await handleEvent(session(), f.deps);
  assert.equal(await handleEvent(session(), f.deps), 'granted');
  assert.ok(isPro(f.store, 'u1'));
});

test('UID が付いていないときは、支払いのメールアドレスのユーザーにする', async () => {
  const f = fakes();
  assert.equal(await handleEvent(session({client_reference_id: null, customer_details: {email: 'ALICE@example.com'}}), f.deps), 'granted');
  assert.ok(isPro(f.store, 'u1'));
});

test('存在しない UID のときも、メールアドレスで探す', async () => {
  const f = fakes();
  assert.equal(await handleEvent(session({client_reference_id: 'nobody', customer_details: {email: 'alice@example.com'}}), f.deps), 'granted');
  assert.ok(isPro(f.store, 'u1'));
});

test('ユーザーが見つからないときは有料版にせず、エラーを記録する', async () => {
  const f = fakes();
  assert.equal(await handleEvent(session({client_reference_id: null}), f.deps), 'unmatched');
  assert.equal(f.store.size, 0);
  assert.equal(f.errors.length, 1);
});

test('支払いがまだ済んでいないときは有料版にしない（あとから届くイベントで有料版になる）', async () => {
  const f = fakes();
  assert.match(await handleEvent(session({payment_status: 'unpaid'}), f.deps), /^ignored/);
  assert.ok(!isPro(f.store, 'u1'));
  const later = session(); later.type = 'checkout.session.async_payment_succeeded';
  assert.equal(await handleEvent(later, f.deps), 'granted');
  assert.ok(isPro(f.store, 'u1'));
});

test('定期課金など、買い切り以外の支払いは無視する', async () => {
  const f = fakes();
  assert.match(await handleEvent(session({mode: 'subscription'}), f.deps), /^ignored/);
  assert.ok(!isPro(f.store, 'u1'));
});

test('STRIPE_PAYMENT_LINK を入れると、別のリンクからの支払いは無視する', async () => {
  const f = fakes();
  f.deps.paymentLink = 'plink_other';
  assert.match(await handleEvent(session(), f.deps), /^ignored/);
  assert.ok(!isPro(f.store, 'u1'));
  f.deps.paymentLink = 'plink_1';
  assert.equal(await handleEvent(session(), f.deps), 'granted');
});

test('全額返金されると有料版をやめ、古い支払いのイベントが届き直しても戻らない', async () => {
  const f = fakes();
  await handleEvent(session(), f.deps);
  assert.equal(await handleEvent(refund(), f.deps), 'revoked');
  assert.ok(!isPro(f.store, 'u1'));
  assert.match(await handleEvent(session(), f.deps), /^ignored/);
  assert.ok(!isPro(f.store, 'u1'));
});

test('一部だけの返金や、このアプリのものでない返金では何もしない', async () => {
  const f = fakes();
  await handleEvent(session(), f.deps);
  assert.match(await handleEvent(refund({refunded: false}), f.deps), /^ignored/);
  assert.match(await handleEvent(refund({payment_intent: 'pi_other'}), f.deps), /^ignored/);
  assert.ok(isPro(f.store, 'u1'));
});

test('管理者が手で付けた有料版は、返金では消さない', async () => {
  const f = fakes();
  await handleEvent(session(), f.deps);
  const manual = new Date(Date.now() + 864e5);
  f.store.set('plans/u1', {until: manual, lifetime: false});
  assert.match(await handleEvent(refund(), f.deps), /^ignored/);
  assert.equal(f.store.get('plans/u1').until, manual);
});

test('関係のないイベントは無視する', async () => {
  const f = fakes();
  assert.match(await handleEvent({type: 'customer.created', data: {object: {}}}, f.deps), /^ignored/);
});
