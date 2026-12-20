import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as jsx from 'react/jsx-runtime';
import ts from 'typescript';
import * as reviewTools from '../src/lib/word-review';
import { ApiError } from '../src/lib/api';
import { confirmedMovieInsight, initialReviewWords, moviePreferences, updateReviewedSpeech, wordReviewWriter, type WordReview } from '../src/lib/word-review';

test('言葉の保存を順に待ち、確認の言葉で最後に1回注文する', async () => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const calls: string[] = [];
  const write = wordReviewWriter(async (words, confirm) => { calls.push(`${words.quote}:${confirm}`); if (calls.length === 1) await gate; });
  const a = write({quote:'汽車',keep_quote:''});
  const b = write({quote:'汽車でほっとした。',keep_quote:''},true);
  await new Promise(resolve=>setTimeout(resolve,0)); assert.deepEqual(calls,['汽車:false']);
  release(); await Promise.all([a,b]);
  assert.deepEqual(calls,['汽車:false','汽車でほっとした。:true']);
});
test('一度失敗しても次の保存・確認を試せる', async () => {
  let count=0;
  const write=wordReviewWriter(async()=>{ if(++count===1) throw Error('offline'); });
  await assert.rejects(write({quote:'',keep_quote:''}));
  await write({quote:'',keep_quote:''},true); assert.equal(count,2);
});

test('聞き取れない声は最大3つの空欄から本人が直し、空に戻すと確定しない', () => {
  const review: WordReview = { version: 1, state: 'pending', quote: 'ほっとした。', keep_quote: '', original: { quote: '', keep_quote: '' }, candidates: [], edited: false,
    speech: Array.from({ length: 4 }, (_, index) => ({ id: `voice-${index}`, mediaId: 'video', from: index, to: index + 1, text: '推測の言葉', confirmed: false })) };
  const initial = initialReviewWords(review);
  assert.equal(initial.speech?.length, 3);
  assert.ok(initial.speech?.every(item => item.text === '' && !item.confirmed));
  const written = updateReviewedSpeech(initial, review, 'voice-1', '風が気持ちいい。');
  assert.deepEqual(written.speech?.[1], { id: 'voice-1', text: '風が気持ちいい。', confirmed: true });
  const empty = updateReviewedSpeech(written, review, 'voice-1', ' ');
  assert.equal(empty.speech?.[1].confirmed, false);
  assert.equal(updateReviewedSpeech(empty, review, 'voice-3', '4つ目'), empty);
  assert.equal(updateReviewedSpeech(empty, review, 'unknown', '無関係'), empty);
  assert.deepEqual(initialReviewWords({ ...review, speech: undefined }), { quote: 'ほっとした。', keep_quote: '' });
});

test('順番待ち中の音声字幕も、呼び出した時点の本人の言葉を保存する', async () => {
  const calls: unknown[] = [];
  const write = wordReviewWriter(async words => { calls.push(words); });
  const words = { quote: '', keep_quote: '', speech: [{ id: 'voice', text: '風が気持ちいい。', confirmed: true }] };
  const pending = write(words, true);
  words.speech[0].text = 'あとで直した言葉';
  await pending;
  assert.deepEqual(calls, [{ quote: '', keep_quote: '', speech: [{ id: 'voice', text: '風が気持ちいい。', confirmed: true }] }]);
});

test('未選択はおまかせで進め、保存した仕上がりは再開しても保つ', () => {
  assert.deepEqual(moviePreferences(), { pace: 'natural', length: 'auto' });
  const review: WordReview = { version: 1, state: 'pending', quote: '景色を覚えていたい。', keep_quote: '', original: { quote: '', keep_quote: '' }, candidates: [], edited: false, preferences: { pace: 'brisk', length: 'short', music: 'none' } };
  assert.deepEqual(initialReviewWords(review).preferences, { pace: 'brisk', length: 'short', music: 'none' });
  assert.deepEqual(moviePreferences({ pace: 'unknown', length: 'unknown' } as never), { pace: 'natural', length: 'auto' });
});

test('仕上がりの選択も本人の言葉と同じ保存順で確認し、後の変更を混ぜない', async () => {
  const calls: unknown[] = [];
  const write = wordReviewWriter(async (words, confirm) => { calls.push({ words, confirm }); });
  const words = { quote: '色を選べた。', keep_quote: '', preferences: { pace: 'brisk' as const, length: 'short' as const, music: 'bright' as const } };
  const pending = write(words, true);
  Object.assign(words.preferences, { pace: 'gentle', length: 'full', music: 'calm' });
  await pending;
  assert.deepEqual(calls, [{ words: { quote: '色を選べた。', keep_quote: '', preferences: { pace: 'brisk', length: 'short', music: 'bright' } }, confirm: true }]);
});

test('動画の短い見出しと読み返す全文は、最後にyesした同じ仮説だけ', () => {
  const yes = { kind: 'insight' as const, id: 'first', label: '色を選ぶ時間', sentence: '自分で色を選べたことを、覚えていたいのかも。', reaction: 'yes' as const };
  assert.deepEqual(confirmedMovieInsight([yes]), { label: yes.label, sentence: yes.sentence });
  for (const reaction of ['no', 'partly', null] as const) assert.equal(confirmedMovieInsight([yes, { ...yes, id: 'last', reaction }]), undefined);
  assert.equal(confirmedMovieInsight([]), undefined);
});

test('注文後の画面読み込みだけ失敗したら、編集に戻さず読み込みだけを再試行する', async () => {
  type Element = { type: unknown; props: Record<string, unknown> };
  const values: unknown[] = [], drafts = new Map<string, unknown>();
  let slot = 0, pending = Promise.resolve(), refreshes = 0, closed = 0;
  const writes: { confirm: boolean; words: unknown }[] = [];
  const useState = (initial: unknown) => {
    const index = slot++;
    if (!(index in values)) values[index] = typeof initial === 'function' ? initial() : initial;
    return [values[index], (next: unknown) => { values[index] = typeof next === 'function' ? next(values[index]) : next; }];
  };
  const action = { busy: false, error: null as string | null, run: (fn: () => Promise<void>) => {
    action.busy = true; action.error = null;
    pending = fn().catch(error => { action.error = error.message; }).finally(() => { action.busy = false; });
    return pending;
  } };
  const exports: { ReviewMovieWords?: (props: Record<string, unknown>) => Element } = {};
  const code = ts.transpileModule(readFileSync(new URL('../src/features/word-review.tsx', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(code, { exports, setTimeout, clearTimeout, require(name: string) {
    if (name === 'react/jsx-runtime') return jsx;
    if (name === 'react') return { useState, useEffect: () => {}, useMemo: (fn: () => unknown) => useState(fn)[0], useRef: (value: unknown) => useState(() => ({ current: value }))[0] };
    if (name === 'react-native') return { View: 'View' };
    if (name === '../components/journey-ui') return Object.fromEntries(['Button','ErrorLine','Field','FormCard','Heading','Note','Screen','Text','TextButton'].map(key => [key, key]));
    if (name === '../components/remori-actor') return { RemoriActor: 'RemoriActor' };
    if (name === '../components/feedback-pressable') return { Pressable: 'Pressable' };
    if (name === '../components/trip-video') return { TripVideo: 'TripVideo' };
    if (name === '../components/music-preview') return { MusicPreview: 'MusicPreview' };
    if (name === '../lib/use-action') return { usePageAction: () => action };
    if (name === '../lib/text-layout') return { useTextLayout: () => ({ fontScale: 1, largeText: false }) };
    if (name === '../lib/flow-drafts') return { useDraftState: (key: string, initial: unknown) => { const [value, set] = useState(() => drafts.has(key) ? drafts.get(key) : initial); return [value, (next: unknown) => { drafts.set(key, next); (set as (next: unknown) => void)(next); }]; } };
    if (name === '../lib/word-review') return reviewTools;
    if (name === '../lib/api') return { ApiError };
    if (name === '../theme') return { theme: { color: {} } };
    throw Error(`想定外の依存: ${name}`);
  } });
  const props = { pageId: 'fictional', initial: { version: 1, state: 'pending', quote: '海を見た。', keep_quote: '', original: { quote: '', keep_quote: '' }, candidates: [], edited: false },
    api: async (_path: string, options: { method: string; body: unknown }) => { writes.push({ confirm: options.method === 'POST', words: options.body }); },
    done: async () => { if (++refreshes === 1) throw Error('読み込み失敗'); }, close: () => { closed++; } };
  const render = () => { slot = 0; return exports.ReviewMovieWords!(props); };
  const nodes = (value: unknown): Element[] => Array.isArray(value) ? value.flatMap(nodes) : value && typeof value === 'object' && 'props' in value ? [value as Element, ...nodes((value as Element).props.children)] : [];
  const press = (tree: Element, text: string) => { const node = nodes(tree).find(node => node.props.children === text); assert.ok(node, text); (node.props.onPress as () => void)(); };
  press(render(), '音楽と仕上がりへ'); press(render(), 'このまま、動画をつくる'); await pending;
  const accepted = render();
  assert.equal(nodes(accepted).filter(node => node.type === 'Field').length, 0);
  assert.equal(nodes(accepted).filter(node => node.props.children === '言葉を見直す').length, 0);
  press(accepted, '進み具合を読み直す'); await pending;
  assert.equal(refreshes, 2);
  assert.equal(writes.length, 1); assert.equal(writes[0].confirm, true);
  (render().props.onBack as () => void)(); assert.equal(closed, 1); assert.equal(writes.length, 1);
  // タッチし直して同じ下書きから再マウントしても、受理済みを編集へ戻さない。
  values.splice(0);
  assert.equal(nodes(render()).filter(node => node.type === 'Field').length, 0);
  // 手元に古い未送信の印があっても、サーバーの受理済みを優先する。
  drafts.set('movie-words:fictional:submitted', false);
  props.initial.state = 'confirmed'; values.splice(0);
  assert.equal(nodes(render()).filter(node => node.type === 'Field').length, 0);
  press(render(), '進み具合を読み直す'); await pending;
  assert.equal(writes.length, 1);

  // POSTの受理は済んだが返信だけ途切れる。その後の編集を、受理済みだと伝えない。
  values.splice(0); drafts.clear(); props.initial.state = 'pending';
  let posted = 0;
  props.api = async (_path, options) => {
    writes.push({ confirm: options.method === 'POST', words: options.body });
    if (++posted === 1) throw new ApiError('返信だけ途切れた', 0);
    throw new ApiError('先の注文は受理済み', 409, 'ALREADY_CONFIRMED');
  };
  press(render(), '音楽と仕上がりへ'); press(render(), 'このまま、動画をつくる'); await pending;
  press(render(), '言葉を見直す');
  const field = nodes(render()).find(node => node.type === 'Field' && node.props.label === 'いちばん残したい場面')!;
  (field.props.onChangeText as (value: string) => void)('あとから言い直した言葉。');
  press(render(), '音楽と仕上がりへ'); press(render(), 'このまま、動画をつくる'); await pending;
  assert.equal(posted, 2);
  const earlier = render();
  assert.ok(nodes(earlier).some(node => node.props.children === '先に届いた内容で、受け付けているよ。'));
  assert.ok(nodes(earlier).some(node => node.props.children === 'あとから直した言葉や音楽には、変わっていないよ。進み具合を見てみよう。'));
  assert.equal(nodes(earlier).filter(node => node.type === 'Field').length, 0);
  press(earlier, '進み具合を読み直す'); await pending; assert.equal(posted, 2);
  values.splice(0);
  assert.ok(nodes(render()).some(node => node.props.children === '先に届いた内容で、受け付けているよ。'), '再タッチしても、後の変更を受理したように見せない');

  for (const status of [400, 409]) {
    values.splice(0); drafts.clear();
    props.api = async () => { throw new ApiError(status === 400 ? '文字が長すぎる' : '処理中', status); };
    press(render(), '音楽と仕上がりへ'); press(render(), 'このまま、動画をつくる'); await pending;
    press(render(), '言葉を見直す');
    assert.equal(nodes(render()).filter(node => node.type === 'Field').length, 2, '通常の入力エラー・処理中を受理済みにしない');
  }
});
