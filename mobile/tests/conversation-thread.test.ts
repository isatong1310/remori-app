import test from 'node:test';
import assert from 'node:assert/strict';
import { conversationThread, talkThreadMessages, tripDiscovery } from '../src/lib/conversation-thread';
import type { ChatItem } from '../src/lib/chat';
import type { TripSummary } from '../src/lib/page';

const proposal: Extract<ChatItem, { kind: 'insight' }> = { kind: 'insight', id: 'idea', label: '自分で選ぶ時間', sentence: '「赤い丸を並べるのが楽しかった」と話してくれたね。', reaction: 'yes' };

test('本人の言葉と明示した写真だけが話した順に積もり、合意ボタンや終了操作は水増ししない', () => {
  const items: ChatItem[] = [{ kind: 'me', text: '[[photo:2]]' }, { kind: 'memoreat', text: '楽しい思い出だね' }, { kind: 'me', text: '赤い丸を並べるのが楽しかった。' }, { kind: 'me', text: 'そろそろ結びたい' }, proposal, { kind: 'me', text: '合ってる' }, { kind: 'me', text: '合ってる' }];
  const before = JSON.stringify(items), thread = conversationThread(items, 2);
  assert.deepEqual(thread.words.map(word => [word.order, word.text, word.photo]), [[1, '', 2], [2, '赤い丸を並べるのが楽しかった。', null], [3, '合ってる', null]]);
  assert.deepEqual(thread.finding?.quotedWordIds, ['word-2']);
  assert.equal(JSON.stringify(items), before);
});

test('新しいno/partlyが前のyesを置き換え、言い直しを元の仮説への合意にしない', () => {
  for (const reaction of ['no', 'partly'] as const) {
    const label = reaction === 'no' ? '違う' : 'ちょっと違う';
    const thread = conversationThread([{ kind: 'me', text: '赤い丸を並べるのが楽しかった。' }, proposal, { kind: 'me', text: '合ってる' }, { ...proposal, id: 'later', label: '別の仮説', reaction }, { kind: 'me', text: `${label}\n丸が並んだ形を覚えていたい。` }], 0);
    assert.equal(thread.finding?.id, 'later'); assert.equal(thread.finding?.reaction, reaction);
    assert.deepEqual(thread.finding?.quotedWordIds, []);
    assert.equal(thread.finding?.correction, '丸が並んだ形を覚えていたい。');
    assert.equal(thread.words.at(-1)?.correction, true);
  }
});

test('似た言葉や後から話した言葉を引用の根拠にせず、明示引用だけを参照する', () => {
  const items: ChatItem[] = [{ kind: 'me', text: '景色を覚えていたい。' }, { ...proposal, sentence: '「赤い丸を並べるのが楽しかった」と「まだ話していない言葉」が印象に残ったのかも。', reaction: null }, { kind: 'me', text: '赤い丸を並べるのが楽しかった。' }];
  assert.deepEqual(conversationThread(items, 0).finding?.quotedWordIds, []);
  assert.equal(conversationThread(items, 0).finding?.reaction, null);
  assert.deepEqual(conversationThread([{ kind: 'me', text: '[[photo:8]]' }], 2).words, []);
});

test('再読込したサーバーの反応ラベルでも合意操作を数えず、否定の原文を保つ', () => {
  const yes = conversationThread([proposal, { kind: 'me', text: '合ってる！' }], 0);
  assert.deepEqual(yes.words, []);
  for (const [reaction, label] of [['partly', 'ちょっと違うかも'], ['no', '違うかな']] as const) {
    const thread = conversationThread([{ ...proposal, reaction }, { kind: 'me', text: `${label}\n言い直したい言葉。` }], 0);
    assert.equal(thread.finding?.correction, '言い直したい言葉。');
    assert.equal(thread.words[0].text, '言い直したい言葉。');
  }
});

test('完成後の結び目はyesだけ確定、no/partlyは本人の言い直しだけを表示する', () => {
  const summary: TripSummary = { peakMediaId: null, peakWords: '', keep: '', self: { label: '古い仮説', reaction: 'yes', words: '' } };
  assert.deepEqual(tripDiscovery(summary), { state: 'confirmed', title: 'いっしょに確かめたこと', text: '古い仮説' });
  for (const reaction of ['no', 'partly'] as const) {
    assert.deepEqual(tripDiscovery({ ...summary, self: { ...summary.self!, reaction, words: '本人の言い直し' } }), { state: 'corrected', title: 'きみが言い直したこと', text: '本人の言い直し' });
    assert.ok(!JSON.stringify(tripDiscovery({ ...summary, self: { ...summary.self!, reaction } })).includes('古い仮説'));
  }
  assert.equal(tripDiscovery({ ...summary, self: { ...summary.self!, reaction: null } })?.state, 'unconfirmed');
});

test('ぼくと話すでも本人原文だけを記録し、参加同意・提案された問いを本人の発見に変えない', () => {
  const messages = talkThreadMessages([{ kind: 'remori', text: '話してもいい？' }, { kind: 'me', text: 'いいよ' }, { kind: 'me', text: '自分で選んだときのことを思い出した。' }, { kind: 'offer', question: '次はどうしたい？', sides: ['a', 'b'] }]);
  const thread = conversationThread(messages, 0);
  assert.equal(thread.words.length, 1); assert.equal(thread.finding, null);
  assert.equal(thread.words[0].text, '自分で選んだときのことを思い出した。');
});
