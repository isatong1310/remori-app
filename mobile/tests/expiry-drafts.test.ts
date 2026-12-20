import test from 'node:test';
import assert from 'node:assert/strict';
import { ChatSession, type ChatDraft } from '../src/lib/chat-session';
import { TalkSession, type TalkDraft } from '../src/lib/talk-session';
import { ApiError, type CallApi } from '../src/lib/api';
import type { ChatItem } from '../src/lib/chat';

const initial: ChatItem[] = [{ kind: 'memoreat', text: 'どんな景色だった？' }];
const chat = (draft: ChatDraft, api: CallApi, items = initial) => new ChatSession({ draft, api, pageId: 'page', initial: items, mediaCount: 2, finished: async () => {} });
const noop = (async () => {}) as CallApi;

test('期限切れで会話を破棄しても、文字と音声認識済みの入力は再タッチ後に戻る', () => {
  const draft: ChatDraft = { input: '' };
  const first = chat(draft, noop); first.setInput('海で話した、まだ送っていない言葉'); first.dispose();
  const second = chat(draft, noop);
  assert.equal(second.getSnapshot().input, '海で話した、まだ送っていない言葉');
  second.dispose();
  assert.equal(chat({ input: '' }, noop).getSnapshot().input, '');
});

for (const saved of [false, true]) test(`送信応答前の期限切れ：保存${saved ? '済みは再送欄に戻さない' : '前は入力を戻す'}`, async () => {
  let release!: () => void;
  const draft: ChatDraft = { input: '' };
  const first = chat(draft, (async () => { await new Promise<void>(r => { release = r; }); }) as CallApi);
  first.setInput('  海で話したこと  '); const sending = first.send(); first.dispose();
  const second = chat(draft, noop, saved ? [...initial, { kind: 'me', text: '海で話したこと' }] : initial);
  assert.equal(second.getSnapshot().input, saved ? '' : '  海で話したこと  ');
  release(); await sending;
  assert.equal(draft.input, saved ? '' : '  海で話したこと  ', '古い応答で新しい入力を変えない');
  second.dispose();
});

test('断られた送信・再開後の成功で入力を失わず、成功済みの文章を復活させない', async () => {
  const draft: ChatDraft = { input: '' };
  const first = chat(draft, (async () => { throw new ApiError('再タッチ', 403, 'NOT_OPENED'); }) as CallApi);
  first.setInput('大切な言葉'); await first.send(); first.dispose();
  const second = chat(draft, (async (_path, options) => { options!.stream!.accepted(); options!.stream!.event({ t: 'done' }); }) as CallApi);
  assert.equal(second.getSnapshot().input, '大切な言葉'); await second.send(); second.dispose();
  const third = chat(draft, noop); assert.equal(third.getSnapshot().input, ''); third.dispose();
});

test('再開した未保存の文章を本人が消した後は、次の期限切れでも復活させない', () => {
  const draft: ChatDraft = { input: '', pending: { text: '消す文章', input: '消す文章', beforeLength: 1 } };
  const first = chat(draft, noop); assert.equal(first.getSnapshot().input, '消す文章');
  first.setInput(''); first.dispose();
  const second = chat(draft, noop); assert.equal(second.getSnapshot().input, ''); second.dispose();
});

const snapshot = (items: unknown[] = [{ kind: 'remori', text: '旅で、どうだった？' }]) => ({ talkId: 'talk', phase: 'metaphor', items });
function talk(draft: TalkDraft, api: CallApi, blocked = () => {}) {
  return new TalkSession({ draft, api, createClientId: () => 'same-client-id', readProof: () => 'grant', home: () => {}, blocked });
}

test('たとえ話の期限切れ後も、未送信の文章と書き直した問いを戻す', async () => {
  const draft: TalkDraft = { input: '', ownQuestion: '', rewriting: false };
  const api = (async () => ({ state: 'active', ...snapshot() })) as CallApi;
  const first = talk(draft, api); await first.open(); first.setInput('伝えたいこと'); first.setOwnQuestion('次の旅で何を大切にしたい？'); first.dispose();
  const second = talk(draft, api); await second.open();
  assert.equal(second.getSnapshot().input, '伝えたいこと'); assert.equal(second.getSnapshot().ownQuestion, '次の旅で何を大切にしたい？'); second.dispose();
});

test('たとえ話の403でも本人の書きかけを消さず、期限の画面へ戻す', async () => {
  let blocked = 0;
  const draft: TalkDraft = { input: '書きかけ', ownQuestion: 'じぶんの問い', rewriting: true };
  const first = talk(draft, (async () => { throw new ApiError('再タッチ', 403, 'NOT_OPENED'); }) as CallApi, () => { blocked++; });
  await first.open(); assert.equal(blocked, 1); assert.equal(draft.input, '書きかけ'); assert.equal(draft.ownQuestion, 'じぶんの問い'); first.dispose();
});

test('たとえ話の送信待ちから戻した文章を編集したら、次の期限でも本人の編集を保つ', async () => {
  for (const input of ['', '書き直した文章']) {
    const draft: TalkDraft = { input: '', ownQuestion: '', rewriting: false, talkId: 'talk', pending: { talkId: 'talk', clientId: 'old-client-id', text: '元の文章', beforeLength: 1 } };
    const api = (async () => ({ state: 'active', ...snapshot() })) as CallApi;
    const first = talk(draft, api); await first.open(); assert.equal(first.getSnapshot().input, '元の文章');
    first.setInput(input); first.dispose();
    const second = talk(draft, api); await second.open(); assert.equal(second.getSnapshot().input, input); second.dispose();
  }
});

for (const saved of [false, true]) test(`たとえ話の送信中に期限切れ：${saved ? '保存済みの重複を防ぐ' : '保存前でも同じ送信IDで再開'}`, async () => {
  const draft: TalkDraft = { input: '', ownQuestion: '', rewriting: false };
  let release!: () => void; const sent: unknown[] = [];
  const api = (async (_path, options) => {
    if (!options?.method) return { state: 'active', ...snapshot() };
    sent.push(options.body); await new Promise<void>(r => { release = r; });
  }) as CallApi;
  const first = talk(draft, api); await first.open(); first.setInput('海で考えた'); const sending = first.send(); first.dispose();
  const second = talk(draft, (async (_path, options) => {
    if (!options?.method) return { state: 'active', ...snapshot(saved ? [...snapshot().items, { kind: 'me', text: '海で考えた' }] : undefined) };
    sent.push(options.body); options!.stream!.event({ t: 'done' });
  }) as CallApi);
  await second.open(); assert.equal(second.getSnapshot().input, saved ? '' : '海で考えた');
  await second.send(); assert.equal(sent.length, saved ? 1 : 2);
  if (!saved) assert.deepEqual(sent[0], sent[1]);
  release(); await sending; second.dispose();
});
