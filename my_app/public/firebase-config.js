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
  // 有料版の説明ページの URL（あれば共有画面に「有料版について」ボタンを出す）
  upgradeUrl: '',
  // true にすると共有画面に「有料版にする」（Stripe Checkout）と「お支払い・解約の管理」を出す（functions/ を反映してから）
  billing: false,
  functionsRegion: 'asia-northeast1',
};
