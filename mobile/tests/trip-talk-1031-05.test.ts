import test from 'node:test';
import assert from 'node:assert/strict';
import { splitTripTalk, tripTalkStage } from '../src/lib/trip-talk';
import { ChatSession } from '../src/lib/chat-session';
import type { ChatItem } from '../src/lib/chat';
import type { CallApi } from '../src/lib/api';

const question: ChatItem = { kind: 'memoreat', text: '残したい場面は？' };
const me: ChatItem = { kind: 'me', text: '何も話さずに海を見ていた時間。' };
const reply: ChatItem = { kind: 'memoreat', text: '「何も話さずに海を見ていた時間」が残っているんだね。' };
const insight: ChatItem = { kind: 'insight', id: 'i', label: '一緒にいるきみ', sentence: 'その時間を大切にしていたのかも。', reaction: null };

test('本人の言葉、引用を含む返事、仮説を元の順序で表示し、履歴と重複しない', () => {
  const items = [question, me, reply, insight];
  const { history, current } = splitTripTalk(items);
  assert.deepEqual(history, [question]);
  assert.deepEqual(current, [me, reply, insight]);
  assert.deepEqual([...history, ...current], items);
  assert.equal(current[1], reply);
});

test('送信直後は前の返事を新しい返事として見せず、最初の問い・空の会話も扱う', () => {
  assert.deepEqual(splitTripTalk([question, me]), { history: [question], current: [me] });
  assert.deepEqual(splitTripTalk([question]), { history: [], current: [question] });
  assert.deepEqual(splitTripTalk([]), { history: [], current: [] });
});

test('回数や引用の内容から完了を推測せず、否定・言い直しでも確かめる段階を保つ', () => {
  assert.equal(tripTalkStage(Array.from({ length: 40 }, () => me)), 0);
  assert.equal(tripTalkStage([{ kind: 'memoreat', text: 'この旅のあなた、結ぶ、あと1つ' }]), 0);
  for (const reaction of [null, 'yes', 'partly', 'no'] as const) assert.equal(tripTalkStage([{ ...insight, reaction }]), 1);
  assert.equal(tripTalkStage([me, reply, insight], true), 2);
});

test('実際のストリームで本文→仮説→本文が届いても、先の返事を消さずに保つ', async () => {
  const session = new ChatSession({ api: (async (_path, options) => {
    options!.stream!.accepted();
    options!.stream!.event({ t: 'text', v: reply.text });
    options!.stream!.event({ t: 'insight', id: insight.id, label: insight.label, sentence: insight.sentence });
    options!.stream!.event({ t: 'text', v: 'きみは、どう思う？' });
    const during = session.getSnapshot();
    assert.deepEqual(splitTripTalk(during.items).current, [me, reply, { ...insight, inner: undefined }]);
    assert.equal(during.draft, 'きみは、どう思う？');
    options!.stream!.event({ t: 'done' });
  }) as CallApi, pageId: 'p', initial: [question], mediaCount: 1, finished: async () => {} });
  session.setInput(me.text); await session.send();
  assert.equal(splitTripTalk(session.getSnapshot().items).current.length, 4);
  assert.equal(session.getSnapshot().draft, '');
  session.dispose();
});
