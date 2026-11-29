// Arbo の Cloud Functions。
//
// stripeWebhook … Stripe の Webhook を受けて、支払いが済んだユーザーを有料版（plans/{uid}）にする。
//   URL: https://asia-northeast1-<プロジェクト ID>.cloudfunctions.net/stripeWebhook
//   設定（デプロイのとき functions/.env から入る。GitHub Actions の「Firebase 管理」が作る）:
//     STRIPE_WEBHOOK_SECRET … Stripe の Webhook の署名シークレット（whsec_...）。これで Stripe から来たものか確かめる
//     STRIPE_PAYMENT_LINK   … （任意）Payment Link の ID（plink_...）。入れると、そのリンクからの支払いだけを有料版にする
import { onRequest } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import Stripe from 'stripe';
import { handleEvent } from './handler.js';

initializeApp();

export const stripeWebhook = onRequest({region: 'asia-northeast1', maxInstances: 5}, async (req, res) => {
  if(req.method !== 'POST'){ res.status(405).send('POST only'); return; }
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if(!secret){
    logger.error('Arbo: STRIPE_WEBHOOK_SECRET が未設定です');
    res.status(500).send('not configured'); return;
  }
  let event;
  try{
    event = Stripe.webhooks.constructEvent(req.rawBody, req.get('stripe-signature') || '', secret);
  }catch(e){
    logger.warn('Arbo: Webhook の署名を確かめられませんでした', {message: e.message});
    res.status(400).send('bad signature'); return;
  }
  try{
    const result = await handleEvent(event, {db: getFirestore(), auth: getAuth(), paymentLink: process.env.STRIPE_PAYMENT_LINK || '', log: logger});
    res.status(200).json({received: true, result});
  }catch(e){
    // 500 を返すと Stripe があとで送り直してくれる
    logger.error('Arbo: Webhook の処理に失敗しました', {event: event.id, type: event.type, message: e.message});
    res.status(500).send('error');
  }
});
