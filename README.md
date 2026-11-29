# Arbo

目標をサブ目標・タスクのツリーに分解し、子の達成度を集計方法（すべて=min・どれか=max・Σ 合計・k 個以上）に従って親へ伝えるアプリです。
前提（依存関係）の設定、「次の一手」の提示、項目ごとの進捗の記録ができます。
「ガントチャート」ボタンで、タスクの所要日数・前提・担当者から自動で引いた日程表（ガントチャート）に切り替えられます。
「共有」で招待したメンバーの中から、タスクごとに担当者を選べます（ツリーの各タスクや進捗の記録パネルの「担当」からも選べ、どこで変えても連動します）。同じ人のタスクは1つずつ順番に、別の人どうしは並行に進む日程になります。担当が「自動」のタスクは、いちばん早く手が空く人に割り当てます。メンバーが1人（またはいない）ときは、すべて1つずつ順番に進める日程です。
ガントチャートでは「休みの期間」（お盆・年末年始など）を登録でき、その日は所要日数に数えず飛ばして日程を引きます。「土日も休みにする」で週末も同じ扱いにできます。
ツリーの上には、いま着手できるタスクを予定の早い順に並べた「今日やること」が出ます（「表示」で自分の担当だけに絞れます）。

アプリ本体は `my_app/index.html` 1ファイル（HTML・CSS・JavaScript）で完結しています。データはブラウザの localStorage に保存され、Firebase を設定してログインすると Firestore にも保存されます（下記）。
Claude の Artifact として公開した場合は、共有された全員が同じツリーを見て編集でき、ほかの人の変更も自動で反映されます（同時に編集したときは後から保存した内容が残ります）。

## Firebase でデータを管理する・チームで共有する

`my_app/public/firebase-config.js` に Firebase の設定を書くと、画面右上に「ログイン」ボタンが出ます。Google でログインすると、ツリー・メンバー・進捗の記録などすべてのデータが Firestore に保存され、ほかの端末で同じアカウントでログインすれば同じデータを使えます。
設定が空のとき・ログインしていないとき・ファイルを直接開いたときは、これまで通りこの端末（localStorage）にだけ保存します。オフラインでもこの端末には保存され、つながったときにクラウドへ送られます（共有中のツリーはオフラインのあいだ閲覧のみです）。

### チームで共有する

ログインすると「共有」ボタンが出ます。

- **新しいツリーを作る** … チーム用のツリーを作ります（最初のログインで自分用の「マイツリー」が自動で作られます。これも共有できます）
- **招待** … メンバーのメールアドレス（Google アカウント）を追加します。招待された人はそのアカウントでログインすると「開くツリー」から選べます。「共有リンクをコピー」で送ったリンクからも開けます
- メンバー全員が同じツリーを見られ、有料版のメンバーは編集できます。ほかの人の変更はすぐに反映されます（同時に編集したときは後から保存した内容が残ります）
- メンバーの追加・解除とツリーの削除はオーナー（作った人）だけができます。オーナー以外は「このツリーから抜ける」ことができます
- タスクの担当者の候補は、そのツリーの共有メンバー（招待した人）と同じです。名前は各自の Google アカウントの表示名を使います。共有から外した人の担当は「自動」に戻ります（ガントチャートで名前を登録する欄はなくしました。担当者を使うときはログインして招待してください）

### 有料版（共有ツリーの編集）

招待はだれでもできますが、共有中（メンバー2人以上）のツリーを編集できるのは有料版のユーザーだけです。制限は画面だけでなく `firestore.rules` でもかけているので、アプリを改造しても回避できません。

- 有料版かどうかは Firestore の `plans/{uid}` の `until`（期限の日時・タイムスタンプ型）で決まり、今より先なら有効です。`plans` はアプリからは書き込めず、管理者（Firebase コンソール・Admin SDK）や決済の仕組みだけが書き込めます
- 無料: 自分1人のツリーの作成・編集・端末間の同期、招待、共有ツリーの閲覧（抜ける・メンバーの追加や解除もできる）
- 有料版: 共有ツリーの編集。オーナーかどうかは関係なく、編集する人それぞれが有料版である必要があります（無料版のオーナーが招待すると、そのツリーはオーナー自身も閲覧のみになります。メンバーを外せば元に戻ります）
- 共有中のツリーは、オフラインのあいだも閲覧のみになります（つながったときに、ほかの人の変更をまとめて上書きしてしまうのを防ぐため）。つながるとすぐ編集できるようになり、オフラインになる前に送りきれなかった変更は取り消して共有の最新に合わせます。自分1人のツリーはオフラインでも編集できます
- 閲覧のみのあいだは、画面でもタスクの追加・削除・名前や進捗の変更などができなくなります（折りたたみや進捗の記録を読むことはできます）
- 期限が切れるとその人は閲覧のみになり、更新すればすぐ編集できるようになります（再読み込みは不要）
- 共有画面のメンバー一覧に、各メンバーが「有料版・編集できます」「無料版・閲覧のみ」「まだ開いていません」（まだ一度もそのツリーを開いていない人）のどれかを表示します
- `firebase-config.js` に `upgradeUrl`（購入ページの URL）を書くと、無料版の人の共有画面に「有料版について」ボタンが出ます

有料版は Stripe のサブスクリプションで売ります（下の「Stripe で有料版を売る」）。払うと Webhook で `plans/{uid}.until` が自動で更新され、解約や支払いの失敗も自動で反映されます。
Stripe を通さずに付け外しする（招待した人に無料で使ってもらうなど）ときは、Actions の「Firebase 管理」（「有料版にする」「有料版をやめる」）からできます。ただし Stripe で契約している人は、次に Stripe から通知が来たときに Stripe の状態で上書きされます。手動でやるときは、Firebase コンソールの Firestore で `plans` コレクションにそのユーザーの UID（Authentication の画面で確認）を ID にしたドキュメントを作り、`until` フィールドをタイムスタンプ型で期限の日時にします。

### Stripe で有料版を売る
`functions/` の Cloud Functions（東京リージョン `asia-northeast1`）が Stripe とつなぎます。Cloud Functions を使うので、Firebase を **Blaze プラン**（従量課金）にする必要があります。

| 関数 | 呼ぶ側 | すること |
|---|---|---|
| `createCheckoutSession` | アプリの「有料版にする」 | Stripe Checkout（購入ページ）を開く。すでに契約中ならポータルを開く |
| `createPortalSession` | アプリの「お支払い・解約の管理」 | カスタマーポータル（カードの変更・解約・領収書）を開く |
| `stripeWebhook` | Stripe | サブスクリプションが変わるたびに、Stripe からいまの状態を読み直して `plans/{uid}` を更新する |

有料版の期限（`until`）の決まり方（`functions/plan.js`）:
- 支払い済み（active・trialing）… 今の請求期間の終わり + 2日
- 支払いに失敗して再試行中（past_due）… その期間の始まり + 3日（Stripe の再試行が尽きて解約になれば、すぐ無料版）
- 解約・未払いなど … すぐ無料版。期間の終わりで解約する設定なら、期間の終わりまでは有料版のまま

Stripe の顧客 ID は `customers/{uid}` に置きます（アプリからは読めません）。`plans/{uid}` には `until`・`via: 'stripe'`・`updatedAt` だけを書きます。

**Stripe のダッシュボード（https://dashboard.stripe.com）で**（最初は「テストモード」で試す）
1. 「商品カタログ」で有料版の商品と、継続（月額など）の価格を作り、価格の ID（`price_…`）を控える
2. 「設定」→「Billing」→「カスタマーポータル」で、解約・カードの変更・請求書の表示を有効にして保存する
3. 「開発者」→「Webhook」→「エンドポイントを追加」で、URL を `https://asia-northeast1-<プロジェクトID>.cloudfunctions.net/stripeWebhook` にし、次のイベントを選ぶ。作ったら署名シークレット（`whsec_…`）を控える
   `checkout.session.completed` `customer.subscription.created` `customer.subscription.updated` `customer.subscription.deleted` `customer.subscription.paused` `customer.subscription.resumed` `invoice.paid` `invoice.payment_failed`
4. 「開発者」→「API キー」でシークレットキー（`sk_test_…`、本番は `sk_live_…`）を控える

**Firebase コンソールで**
5. 「使用量と請求額」→ Blaze プランにアップグレードする（予算アラートも設定しておく）
6. Google Cloud コンソールの IAM で、`FIREBASE_SERVICE_ACCOUNT` のサービスアカウントに「Cloud Functions 管理者」「Secret Manager 管理者」「サービス アカウント ユーザー」「Cloud Build 編集者」「Artifact Registry 管理者」のロールを足す（関数の反映に必要）

**GitHub の Settings → Environments → production で**
7. Secrets に `STRIPE_SECRET_KEY`（4）と `STRIPE_WEBHOOK_SECRET`（3）、Variables に `STRIPE_PRICE_ID`（1）と `APP_URL`（公開ページの URL。例: `https://sollall.github.io/todoapp/`）を入れる
8. `FIREBASE_CONFIG` に `billing: true` を足す（共有画面に「有料版にする」「お支払い・解約の管理」が出ます）

**GitHub の Actions タブで**
9. 「Firebase 管理」→「決済の関数を反映（functions）」を実行する（キーを Secret Manager に入れて関数を反映します）。続けて「ルールを反映」と「Deploy to GitHub Pages」も実行する
10. Stripe のテストモードのまま、アプリの共有画面の「有料版にする」から、テスト用のカード `4242 4242 4242 4242` で払ってみる。戻ってきて数秒で「有料版・編集できます」になればつながっています。「お支払い・解約の管理」から解約して、期間の終わりに無料版に戻ることも確かめる
11. 本番では Stripe を本番モードに切り替え、1・3・4 を本番モードで作り直して 7 を入れ替え、9 をもう一度実行する

関数のテストは `cd functions && npm ci && npm test`（期限の決まり方だけを確かめます）。手元で Webhook まで試すときは、エミュレーター（`firebase emulators:start --only auth,firestore,functions --project demo-arbo`、`functions/.env` と `functions/.secret.local` にキーを書く）と Stripe CLI（`stripe listen --forward-to localhost:5001/demo-arbo/asia-northeast1/stripeWebhook`）を使います。


データは `trees/{ツリーID}` に1ツリー1ドキュメント（`name`・`owner`・`ownerEmail`・`members`・`json`）で保存され、`members` に入っているメールアドレスの人だけが読み書きできます（`firestore.rules`）。`users/{uid}` には自分用ツリーの ID と最後に開いたツリーを覚えています。

### Firebase なしで試す（テストモード）

URL の最後に `?demo` を付けて開くと、Firebase を使わずに、ログイン・共有・招待・有料版の動きをブラウザの中だけで試せます（公開ページなら `https://<owner>.github.io/todoapp/?demo`、手元なら `npm run dev` で開いた URL に `?demo`）。Firebase の設定は要りません。

- 右上の「ログイン」で好きなメールアドレスを入れるとそのユーザーになります。**別のタブで開くと別のユーザーでログインできる**ので、タブを2つ並べて招待する側・される側を試せます（変更はタブどうしですぐ伝わります）
- 画面上部のバーの「有料版にする／無料版に戻す」で、いまのユーザーの有料版を切り替えられます
- 「テストデータを消す」で最初からやり直せます。テストモードのデータは普段のデータとは別に、このブラウザだけに保存されます（ほかの端末やほかの人とはつながりません）
- 読み書きの可否は `my_app/public/demo-backend.js` で `firestore.rules` と同じ決まりをまねしています。`firestore.rules` を変えたらこちらも合わせて変えてください（本物のルール自体の確認はエミュレーターか本物の Firebase で行います）

### GitHub Pages で使う（設定手順）

GitHub Pages が本番です。本番用の Firebase プロジェクトを1つ作り、その設定を GitHub に入れます。開発・検証は、テストモード（`?demo`）と手元のエミュレーターで行います（本番の Firebase を触らずに済みます）。

本番の設定は、Settings → Environments → **production** にまとめて置きます（設定と鍵は同じ本番用プロジェクトを指す組なので、同じ場所に置きます）。

| 入れるもの | 種類 | 理由 |
|---|---|---|
| `FIREBASE_CONFIG`（`apiKey` など） | Environment **variable** | ブラウザに配られる公開情報なので、隠す必要がない |
| `FIREBASE_SERVICE_ACCOUNT`（管理用の鍵） | Environment **secret** | 管理者権限の鍵なので秘密。リポジトリには置かない |

`production` 環境は「Deploy to GitHub Pages」と「Firebase 管理」の両方が使います。「Deployment branches and tags」を `main` だけにしておくと、ほかのブランチから本番の設定や鍵を使えなくなります。「Required reviewers」を付けると、ページの公開も含めて実行のたびに承認が必要になります。
鍵が未登録のあいだは、push 時のルールの反映は飛ばします（失敗にはなりません）。鍵と `FIREBASE_CONFIG` のプロジェクトが違うときは、間違ったプロジェクトを触らないよう止まります。

**Firebase コンソール（https://console.firebase.google.com）で**

1. プロジェクトを作る
2. 「Authentication」→「始める」→「Sign-in method」で **Google** を有効にする
3. 「Firestore Database」→「データベースを作成」（本番環境モードで可。ルールはあとで GitHub Actions から入れます）
4. 「プロジェクトの設定」→「全般」→「マイアプリ」でウェブアプリ（`</>`）を追加し、表示される `const firebaseConfig = { ... };` をコピーしておく
5. 「プロジェクトの設定」→「サービス アカウント」→「新しい秘密鍵の生成」で鍵（JSON ファイル）をダウンロードする（**この鍵は秘密です。リポジトリにコミットしたり人に渡したりしないでください**）

**GitHub のリポジトリの Settings で**

6. 「Environments」→「New environment」で `production` を作る（すでにあればそれを開く）。「Deployment branches and tags」は「Selected branches and tags」にして `main` だけを追加する
7. その「Environment variables」に `FIREBASE_CONFIG` を作り、4 でコピーした `const firebaseConfig = { ... };` をそのまま貼る（`{ ... }` の部分だけでも可。`upgradeUrl: "https://..."` を足すと購入ページへのボタンが出ます）
8. 同じ画面の「Environment secrets」に `FIREBASE_SERVICE_ACCOUNT` を作り、5 の JSON ファイルの中身を全部貼る

**GitHub の Actions タブで**

9. 「Firebase 管理」→「Run workflow」で「ルールを反映（firestore.rules）」を実行する（以後 `main` の `firestore.rules` を変えると自動で反映されます）
10. 同じく「GitHub Pages のドメインでログインを許可」を実行する（`<owner>.github.io` を承認済みドメインに追加します。コンソールの Authentication →「設定」→「承認済みドメイン」から手で足しても同じです）
11. 「Deploy to GitHub Pages」を実行する（`main` に push しても動きます）。公開されるページの `firebase-config.js` に 7 の設定が入ります

ローカル（`npm run dev`）で試すときは、`my_app/public/firebase-config.js` に同じ設定を書きます（`localhost` は最初から承認済みです）。

### 招待と有料版の動作を確かめる

1. 公開ページを開き、Google アカウント A でログイン →「共有」→「新しいツリーを作る」
2. アカウント B（別のブラウザやシークレットウィンドウ）でも一度ログインしておく
3. A で B のメールアドレスを招待すると、A も B も無料版なので閲覧のみになる。B の「共有」→「開くツリー」から A のツリーを開ける
4. Actions →「Firebase 管理」→「有料版にする」で A（と B）のメールアドレスと日数を入れて実行すると、再読み込みなしで編集できるようになり、メンバー一覧の表示も「有料版・編集できます」に変わる（「有料版をやめる」で元に戻る）

ログインや読み込みに失敗したときは、画面右上の表示に原因（承認済みドメイン・Google ログインが無効・ルール未反映など）が出ます。詳しくはブラウザの開発者ツールのコンソールを見てください。

### 管理用スクリプト（scripts/admin.mjs）

Actions の「Firebase 管理」から使うスクリプトです。手元で使うときは `GOOGLE_APPLICATION_CREDENTIALS` にサービスアカウントの鍵ファイルのパスを入れて実行します。

```bash
cd scripts && npm ci
GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json node admin.mjs set-plan someone@example.com 30
```

### 手元で試す（エミュレーター）

本物の Firebase プロジェクトを使わずに試すときは、Java を入れたうえで次を実行し、`firebase-config.js` を `projectId: 'demo-arbo'` と `emulator: {auth: '127.0.0.1:9099', firestore: '127.0.0.1:8080'}` を含む設定にします（ログインはエミュレーターの画面で好きなメールアドレスを入れて行えます）。

```bash
firebase emulators:start --only auth,firestore --project demo-arbo
```

### Firebase Hosting で公開する（任意）

GitHub Pages の代わりに Firebase Hosting でも公開できます（`firebase.json` にビルドと公開先を設定済み）。この場合、承認済みドメインの追加は不要です。

```bash
firebase deploy --only hosting
```

## 起動方法

`my_app/index.html` をブラウザで直接開くだけでも動きます。開発サーバーを使う場合は次の通りです。

```bash
cd my_app
npm install
npm run dev
```

## その他のコマンド

- `npm run build` - プロダクションビルド（`dist/` に出力）
- `npm run preview` - ビルド後のプレビュー

## 公開（GitHub Pages）

`main` に push すると `.github/workflows/deploy.yml` がビルドして GitHub Pages に公開します（Actions タブから手動実行も可）。
初回のみ、リポジトリの Settings → Pages → Build and deployment の Source を「GitHub Actions」にしてください。

## アプリとしてインストール（PWA）

公開ページはインストールできる Web アプリ（PWA）になっています。Chrome / Edge のアドレスバーのインストールボタン、スマホでは「ホーム画面に追加」から入れられ、一度開けばオフラインでも起動します。

- `my_app/public/manifest.webmanifest` … アプリ名・アイコン・色
- `my_app/public/sw.js` … Service Worker（Firebase SDK もキャッシュしてオフライン起動に対応）。アプリ本体はネット優先（更新はすぐ反映）、つながらないときは保存済みのものを使う。キャッシュの中身を大きく変えたときは `VERSION` を上げる
- `my_app/public/icons/` … アイコン（`icon.svg` / `maskable.svg` が元データ）

## Microsoft Store への公開手順

1. `main` に push して GitHub Pages に公開されたことを確認する
2. https://www.pwabuilder.com に公開 URL を入れて診断し、「Package For Stores」→ Windows でパッケージを作る
3. Partner Center（https://partner.microsoft.com/dashboard）で開発者登録（個人は無料）し、アプリ名を予約する
4. 予約で表示される Package ID・Publisher などを PWABuilder に入れてパッケージを作り直し、`.msixbundle` を Partner Center にアップロードして審査に出す

ストア版の中身は公開ページそのものなので、以後は push するだけで内容が更新されます（アイコンや名前を変えたときだけパッケージを作り直す）。
