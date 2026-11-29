// Firebase の設定。Firebase コンソール →「プロジェクトの設定」→「マイアプリ」（ウェブアプリ）の
// firebaseConfig をそのまま貼り付けてください。この値は公開しても問題ありません（アクセス制御は firestore.rules で行います）。
// 空のままなら Firebase は使わず、これまで通りこの端末（localStorage）にだけ保存します。
window.FIREBASE_CONFIG = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: '',
  // 有料版の購入ページの URL（あれば共有画面にボタンを出す）。Stripe の Payment Link（https://buy.stripe.com/...）なら
  // 「有料版を購入」ボタンになり、支払いが済むと自動で有料版になる（README の「Stripe で買い切りの有料版を売る」）
  upgradeUrl: '',
};
