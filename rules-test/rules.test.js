// firestore.rules のテスト。rules-test フォルダで `npm test` を実行すると、Firestore エミュレータを起動して流す
import {test, before, after, beforeEach} from 'node:test';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment, assertSucceeds, assertFails} from '@firebase/rules-unit-testing';
import {doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where, arrayUnion, arrayRemove, Timestamp, FieldPath} from 'firebase/firestore';

const OWNER = {uid: 'u-owner', email: 'owner@example.com'};
const MEMBER = {uid: 'u-member', email: 'member@example.com'};
const OTHER = {uid: 'u-other', email: 'other@example.com'};
const T = 'tree1';
const DAY = 864e5;
const future = () => Timestamp.fromMillis(Date.now() + 30 * DAY);
const past = () => Timestamp.fromMillis(Date.now() - DAY);

let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-arbo',
    firestore: {rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8')},
  });
});
after(() => env && env.cleanup());
beforeEach(() => env.clearFirestore());

const db = (u, verified = true) => env.authenticatedContext(u.uid, {email: u.email, email_verified: verified}).firestore();
const seed = fn => env.withSecurityRulesDisabled(c => fn(c.firestore()));
const setPlan = (u, until) => seed(f => setDoc(doc(f, 'plans', u.uid), {until, email: u.email}));
const tree = (members = [OWNER.email]) => ({
  name: 'ツリー', owner: OWNER.uid, ownerEmail: OWNER.email, members, json: '{"roots":[]}', updatedAt: 1,
});
const seedTree = (members, extra = {}) => seed(f => setDoc(doc(f, 'trees', T), {...tree(members), ...extra}));
const shared = [OWNER.email, MEMBER.email];

/* ---------- plans ---------- */
test('plans: 本人は自分の plans を読める', async () => {
  await setPlan(MEMBER, future());
  await assertSucceeds(getDoc(doc(db(MEMBER), 'plans', MEMBER.uid)));
});
test('plans: ほかの人の plans は読めない', async () => {
  await setPlan(MEMBER, future());
  await assertFails(getDoc(doc(db(OWNER), 'plans', MEMBER.uid)));
});
test('plans: 一覧は取れない（本人でも）', async () => {
  await setPlan(MEMBER, future());
  await assertFails(getDocs(collection(db(MEMBER), 'plans')));
});
test('plans: 未ログインでは読めない', async () => {
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'plans', MEMBER.uid)));
});
test('plans: クライアントからは書けない（本人でも）', async () => {
  await assertFails(setDoc(doc(db(MEMBER), 'plans', MEMBER.uid), {until: future()}));
});

/* ---------- trees: 読み書きの基本 ---------- */
test('trees: メールアドレス未確認のユーザーは作れない', async () => {
  await assertFails(setDoc(doc(db(OWNER, false), 'trees', T), tree()));
});
test('trees: 自分だけをメンバーにしたツリーを作れる', async () => {
  await assertSucceeds(setDoc(doc(db(OWNER), 'trees', T), tree()));
});
test('trees: ほかの人を入れた状態では作れない', async () => {
  await assertFails(setDoc(doc(db(OWNER), 'trees', T), tree(shared)));
});
test('trees: メンバー以外は読めない・一覧にも出ない', async () => {
  await seedTree(shared);
  await assertFails(getDoc(doc(db(OTHER), 'trees', T)));
  await assertSucceeds(getDoc(doc(db(MEMBER), 'trees', T)));
  await assertSucceeds(getDocs(query(collection(db(MEMBER), 'trees'), where('members', 'array-contains', MEMBER.email))));
  await assertFails(getDocs(collection(db(OTHER), 'trees')));
});
test('trees: 削除はオーナーだけ', async () => {
  await seedTree(shared);
  await assertFails(deleteDoc(doc(db(MEMBER), 'trees', T)));
  await assertSucceeds(deleteDoc(doc(db(OWNER), 'trees', T)));
});

/* ---------- trees: 有料版の制限（中身の変更） ---------- */
test('中身: 自分1人のツリーは無料版でも編集できる', async () => {
  await seedTree([OWNER.email]);
  await assertSucceeds(updateDoc(doc(db(OWNER), 'trees', T), {json: '{"x":1}', updatedAt: 2}));
});
test('中身: 共有中のツリーは無料版では編集できない', async () => {
  await seedTree(shared);
  await assertFails(updateDoc(doc(db(OWNER), 'trees', T), {json: '{"x":1}'}));
  await assertFails(updateDoc(doc(db(MEMBER), 'trees', T), {name: '別名'}));
});
test('中身: 共有中のツリーも有料版なら編集できる', async () => {
  await seedTree(shared);
  await setPlan(MEMBER, future());
  await assertSucceeds(updateDoc(doc(db(MEMBER), 'trees', T), {json: '{"x":1}', updatedAt: 2}));
});
test('中身: 期限切れの有料版では編集できない', async () => {
  await seedTree(shared);
  await setPlan(MEMBER, past());
  await assertFails(updateDoc(doc(db(MEMBER), 'trees', T), {json: '{"x":1}'}));
});
test('中身: 無料版のオーナーは、メンバーの追加と中身の変更を1回にまとめられない（すり抜け防止）', async () => {
  await seedTree([OWNER.email]);
  await assertFails(updateDoc(doc(db(OWNER), 'trees', T), {members: arrayUnion(MEMBER.email), json: '{"x":1}'}));
});
test('中身: 無料版のオーナーは、メンバーの解除と中身の変更を1回にまとめられない', async () => {
  await seedTree(shared);
  await assertFails(updateDoc(doc(db(OWNER), 'trees', T), {members: arrayRemove(MEMBER.email), json: '{"x":1}'}));
});
test('中身: 有料版のオーナーはメンバーの追加と中身の変更を同時にできる', async () => {
  await seedTree([OWNER.email]);
  await setPlan(OWNER, future());
  await assertSucceeds(updateDoc(doc(db(OWNER), 'trees', T), {members: arrayUnion(MEMBER.email), json: '{"x":1}'}));
});

/* ---------- trees: メンバー ---------- */
test('メンバー: 無料版のオーナーでも招待・解除はできる', async () => {
  await seedTree([OWNER.email]);
  await assertSucceeds(updateDoc(doc(db(OWNER), 'trees', T), {members: arrayUnion(MEMBER.email)}));
  await assertSucceeds(updateDoc(doc(db(OWNER), 'trees', T), {members: arrayRemove(MEMBER.email)}));
});
test('メンバー: オーナーは自分を外せない', async () => {
  await seedTree(shared);
  await assertFails(updateDoc(doc(db(OWNER), 'trees', T), {members: [MEMBER.email]}));
});
test('メンバー: メンバーは自分だけ抜けられる。ほかの人の追加や解除はできない', async () => {
  await seedTree([OWNER.email, MEMBER.email, OTHER.email]);
  await assertFails(updateDoc(doc(db(MEMBER), 'trees', T), {members: arrayRemove(OTHER.email)}));
  await assertFails(updateDoc(doc(db(MEMBER), 'trees', T), {members: arrayUnion('x@example.com')}));
  await assertSucceeds(updateDoc(doc(db(MEMBER), 'trees', T), {members: arrayRemove(MEMBER.email)}));
});
test('メンバー: オーナーは変えられない', async () => {
  await seedTree(shared);
  await setPlan(MEMBER, future());
  await assertFails(updateDoc(doc(db(MEMBER), 'trees', T), {owner: MEMBER.uid}));
});

/* ---------- trees: names / uids ---------- */
test('names/uids: 自分の分だけ書ける。UID は本人のものだけ', async () => {
  await seedTree(shared);
  const r = doc(db(MEMBER), 'trees', T);
  await assertSucceeds(updateDoc(r, new FieldPath('names', MEMBER.email), 'メンバー'));
  await assertSucceeds(updateDoc(r, new FieldPath('uids', MEMBER.email), MEMBER.uid));
  await assertFails(updateDoc(r, new FieldPath('names', OWNER.email), 'なりすまし'));
  await assertFails(updateDoc(r, new FieldPath('uids', MEMBER.email), OTHER.uid));
});

/* ---------- trees: proUntil（メンバー一覧の有料版表示） ---------- */
test('proUntil: 自分の plans と同じ期限を書ける（無料版でも共有中でも）', async () => {
  await seedTree(shared);
  const until = future();
  await setPlan(MEMBER, until);
  await assertSucceeds(updateDoc(doc(db(MEMBER), 'trees', T), new FieldPath('proUntil', MEMBER.email), until));
});
test('proUntil: 期限切れの期限もそのまま写せる', async () => {
  await seedTree(shared);
  const until = past();
  await setPlan(MEMBER, until);
  await assertSucceeds(updateDoc(doc(db(MEMBER), 'trees', T), new FieldPath('proUntil', MEMBER.email), until));
});
test('proUntil: plans がなければ null だけ書ける', async () => {
  await seedTree(shared);
  const r = doc(db(MEMBER), 'trees', T);
  await assertSucceeds(updateDoc(r, new FieldPath('proUntil', MEMBER.email), null));
  await assertFails(updateDoc(r, new FieldPath('proUntil', MEMBER.email), future()));
});
test('proUntil: plans と違う期限は書けない（有料版のふりはできない）', async () => {
  await seedTree(shared);
  await setPlan(MEMBER, past());
  await assertFails(updateDoc(doc(db(MEMBER), 'trees', T), new FieldPath('proUntil', MEMBER.email), future()));
});
test('proUntil: ほかのメンバーの分は書けない（オーナーでも）', async () => {
  await seedTree(shared);
  await setPlan(OWNER, past());
  await assertFails(updateDoc(doc(db(OWNER), 'trees', T), new FieldPath('proUntil', MEMBER.email), past()));
});
