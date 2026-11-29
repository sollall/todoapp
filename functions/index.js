// Arbo の決済（Stripe）。有料版は月額などのサブスクリプションで、状態は Webhook で plans/{uid}.until に自動で反映する。
//
//   createCheckoutSession（アプリから呼ぶ） … Stripe Checkout（購入ページ）の URL を返す
//   createPortalSession（アプリから呼ぶ）   … カスタマーポータル（カードの変更・解約・領収書）の URL を返す
//   stripeWebhook（Stripe から呼ばれる）     … サブスクリプションが変わるたびに plans/{uid}.until を更新する
//
// 設定（README の「Stripe で有料版を売る」を参照）:
//   Secret  STRIPE_SECRET_KEY      … Stripe のシークレットキー（sk_live_… / テスト中は sk_test_…）
//   Secret  STRIPE_WEBHOOK_SECRET  … Webhook の署名シークレット（whsec_…）
//   Param   STRIPE_PRICE_ID        … 有料版の価格の ID（price_…）
//   Param   APP_URL                … アプリの URL（購入・ポータルから戻る先。例: https://sollall.github.io/todoapp/）
//
// Firestore:
//   customers/{uid}  … Stripe の顧客 ID（サーバーだけが読み書きする。firestore.rules でアプリからは読めない）
//   plans/{uid}      … until（期限）・via: 'stripe'・updatedAt。アプリはこれを見て編集できるかを決める
import {initializeApp} from 'firebase-admin/app';
import {getFirestore, Timestamp, FieldValue} from 'firebase-admin/firestore';
import {setGlobalOptions, logger} from 'firebase-functions/v2';
import {onCall, onRequest, HttpsError} from 'firebase-functions/v2/https';
import {defineSecret, defineString} from 'firebase-functions/params';
import Stripe from 'stripe';
import {planUntil, hasLive} from './plan.js';

const STRIPE_SECRET_KEY = defineSecret('STRIPE_SECRET_KEY');
const STRIPE_WEBHOOK_SECRET = defineSecret('STRIPE_WEBHOOK_SECRET');
const STRIPE_PRICE_ID = defineString('STRIPE_PRICE_ID', {description: '有料版の価格の ID（price_…）'});
const APP_URL = defineString('APP_URL', {description: 'アプリの URL（例: https://sollall.github.io/todoapp/）'});

setGlobalOptions({region: 'asia-northeast1', maxInstances: 10});
initializeApp();
const db = getFirestore();

let stripeClient = null;
const stripe = () => stripeClient || (stripeClient = new Stripe(STRIPE_SECRET_KEY.value()));
const appUrl = () => {
  const u = new URL(APP_URL.value());
  if(u.protocol !== 'https:' && u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') throw new Error('APP_URL は https にしてください');
  return u;
};
const backTo = (q) => { const u = appUrl(); if(q) u.searchParams.set('checkout', q); return u.href; };

// ログインしていて、メールアドレスが確認済み（firestore.rules と同じ条件）の人だけ
function caller(req){
  const a = req.auth;
  if(!a || !a.token.email || a.token.email_verified !== true) throw new HttpsError('unauthenticated', 'ログインしてください');
  return {uid: a.uid, email: a.token.email.toLowerCase()};
}

async function customerIdOf(uid){
  const s = await db.doc('customers/' + uid).get();
  return s.exists ? s.get('customerId') : null;
}

// Stripe の顧客を1人1つ用意する（ボタンの連打で2つできないよう idempotencyKey を付ける）
async function ensureCustomer({uid, email}){
  const id = await customerIdOf(uid);
  if(id) return id;
  const c = await stripe().customers.create({email, metadata: {uid}}, {idempotencyKey: 'arbo-customer-' + uid});
  await db.doc('customers/' + uid).set({customerId: c.id, createdAt: FieldValue.serverTimestamp()}, {merge: true});
  return c.id;
}

const allSubs = async customer =>
  (await stripe().subscriptions.list({customer, status: 'all', limit: 100})).data;

export const createCheckoutSession = onCall({secrets: [STRIPE_SECRET_KEY]}, async req => {
  const me = caller(req);
  const customer = await ensureCustomer(me);
  // すでに続いているサブスクリプションがあれば二重に払わせない（アプリはポータルを開く）
  if(hasLive(await allSubs(customer))) throw new HttpsError('already-exists', 'すでに有料版を契約しています');
  const s = await stripe().checkout.sessions.create({
    mode: 'subscription',
    customer,
    client_reference_id: me.uid,
    line_items: [{price: STRIPE_PRICE_ID.value(), quantity: 1}],
    subscription_data: {metadata: {uid: me.uid}},
    allow_promotion_codes: true,
    locale: 'ja',
    success_url: backTo('success'),
    cancel_url: backTo('cancel'),
  });
  return {url: s.url};
});

export const createPortalSession = onCall({secrets: [STRIPE_SECRET_KEY]}, async req => {
  const me = caller(req);
  const customer = await customerIdOf(me.uid);
  if(!customer) throw new HttpsError('failed-precondition', 'まだ Stripe でのお支払いがありません');
  const s = await stripe().billingPortal.sessions.create({customer, return_url: backTo('')});
  return {url: s.url};
});

// 顧客のサブスクリプションを Stripe から読み直して plans/{uid} に書く。
// イベントの中身ではなく毎回いまの状態を読むので、イベントが重複したり順番が入れ替わったりしても結果は同じになる
async function syncCustomer(customerId){
  const c = await stripe().customers.retrieve(customerId);
  if(c.deleted){ logger.warn('削除済みの顧客', {customerId}); return; }
  let uid = c.metadata && c.metadata.uid;
  if(!uid){
    // アプリ以外（Stripe のダッシュボードなど）で作られた顧客は、customers/{uid} から探す
    const q = await db.collection('customers').where('customerId', '==', customerId).limit(1).get();
    uid = q.empty ? null : q.docs[0].id;
  }
  if(!uid){ logger.warn('どのユーザーの顧客か分かりません', {customerId}); return; }
  const subs = await allSubs(customerId);
  const until = planUntil(subs);
  await db.doc('plans/' + uid).set({
    until: Timestamp.fromMillis(until),
    via: 'stripe',
    updatedAt: FieldValue.serverTimestamp(),
  }, {merge: true});
  logger.info('有料版を更新', {uid, customerId, until: new Date(until).toISOString(), statuses: subs.map(s => s.status)});
}

const HANDLED = new Set([
  'checkout.session.completed',
  'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted',
  'customer.subscription.paused', 'customer.subscription.resumed',
  'invoice.paid', 'invoice.payment_failed',
]);

export const stripeWebhook = onRequest({secrets: [STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET]}, async (req, res) => {
  if(req.method !== 'POST'){ res.status(405).send('POST only'); return; }
  let event;
  try{ event = stripe().webhooks.constructEvent(req.rawBody, req.get('stripe-signature'), STRIPE_WEBHOOK_SECRET.value()); }
  catch(e){ logger.warn('Webhook の署名を確かめられませんでした', {message: e.message}); res.status(400).send('bad signature'); return; }
  if(!HANDLED.has(event.type)){ res.json({received: true, ignored: event.type}); return; }
  const o = event.data.object;
  const customer = typeof o.customer === 'string' ? o.customer : o.customer && o.customer.id;
  if(!customer){ res.json({received: true}); return; }
  try{ await syncCustomer(customer); res.json({received: true}); }
  catch(e){
    // 500 を返すと Stripe があとで送り直してくれる
    logger.error('有料版を更新できませんでした', {type: event.type, id: event.id, customer, message: e.message});
    res.status(500).send('sync failed');
  }
});
