import test from 'node:test';
import assert from 'node:assert/strict';
import { loader } from '../../../../scripts/sim-kizuki/runtime.mjs';

const load = loader({});
const { evidenceMaterial, evidenceProblems, groundingProblems } = await load('src/lib/server/kizuki/evidence.ts');
const { checkInsight, INSIGHT_RULES } = await load('src/lib/server/kizuki/insight-rules.ts');
const { TALK_PERSONA } = await load('src/lib/server/kizuki/persona.ts');
// 実際の本人の記録ではなく、AIの返事も固定した架空の例だけ。
const event = (over = {}) => ({
  id: 'fictional-1', kind: 'trip', title: '風車の公園', date: '2026-11-01', boundAt: '2026-11-02',
  together: null, axes: null, keepReason: '自分で曲がる道を選んだこと', confirmedSelf: null,
  happening: '', moment: '赤い旗のところで、行き先を自分で決めた', summary: '風車の公園で分かれ道を選んだ',
  heavy: false, bookWords: [], ...over,
});
const draft = (over = {}) => ({
  format: 'finding', metaphor: '', meaning: '風車の公園では、自分で行き先を選ぶ余地が大事だったのかも', change: '',
  sides: ['予定の道', '気になった道'], question: 'そのとき、予定の道と気になった道、どちらを大事にしたい？',
  matches_pair: 'neither', trips: ['風車の公園'], evidence: [{ eventId: 'fictional-1', source: 'moment', scene: '旗の前で進路を決めた場面' }], ...over,
});
const checked = (raw, events = [event()]) => checkInsight(raw, events, { requireEvidence: true });

test('未知だけ・sure:false・重い記録は、自己理解の場面材料にしない', () => {
  const unknown = event({ keepReason: 'わからない', moment: '写真だと分からない', summary: '読み取れなかった' });
  assert.deepEqual(evidenceMaterial([unknown]), []);
  assert.deepEqual(evidenceMaterial([event({ sure: false })]), []);
  assert.deepEqual(evidenceMaterial([event({ heavy: true })]), []);
  assert.equal(checked(draft(), [unknown]).ok, false);
  assert.equal(checked(draft(), [event({ sure: false })]).ok, false);
  assert.ok(evidenceProblems(draft().evidence, [unknown]).some(reason => reason.includes('分からない欄')));
});

test('本人の材料がないとき、整った一般論の返事でも採用しない', () => {
  const unknown = event({ keepReason: '', moment: '', summary: '' });
  const generic = draft({ meaning: '風車の公園は、かけがえのない時間だったのかも' });
  assert.equal(checked(generic, [unknown]).ok, false);
  assert.match(checked(generic).reason, /一般論/);
  assert.equal(checked(draft({ meaning: '', metaphor: '', change: '', evidence: [] })).ok, false, '空の結果を架空の答えで埋めず、既存の作成失敗経路へ渡す');
});

test('写真の見た目から関係を足した場面と自己理解を拒否する', () => {
  const relation = draft({ evidence: [{ eventId: 'fictional-1', source: 'moment', scene: '恋人と旗の前で進路を決めた場面' }] });
  assert.match(checked(relation).reason, /恋人.*材料にない/);
  assert.match(checked(draft({ meaning: '風車の公園では、兄弟に行き先を伝えることが大事だったのかも' })).reason, /兄弟.*材料にない/);
});

test('本人が言っていない気持ちを仮説の形にしても通さない', () => {
  for (const text of [
    '風車の公園では、寂しさから自分で道を選んだのかも',
    '風車の公園では、我慢して皆に合わせていたのかも',
    '風車の公園では、安心できる時間がほしかったのかも',
  ]) assert.equal(checked(draft({ meaning: text })).ok, false, text);
});

test('本人が確かめた関係や気持ちが材料にあるなら、言い換えた仮説は使える', () => {
  const known = event({
    summary: '兄弟と分かれ道を選んだ',
    confirmedInsight: { kind: 'correction', text: '自分で選べると、ほっとする' },
  });
  assert.equal(checked(draft({ meaning: '風車の公園では、兄弟と進みながら、自分で選べることが安心につながったのかも' }), [known]).ok, true);
  assert.deepEqual(groundingProblems('友だちと歩けてうれしかったのかも', ['友人と歩き、嬉しかった']), []);
});

test('正常な具体的仮説と、たとえとしての架空の話は残す', () => {
  assert.equal(checked(draft()).ok, true);
  const metaphor = draft({ format: 'metaphor', metaphor: 'きみは、好きな道を選ぶ旅人みたい。' });
  assert.equal(checked(metaphor).ok, true);
});

test('両方の指示に未知と原文の区別があり、誰にでも言える返しを要求しない', () => {
  for (const prompt of [TALK_PERSONA, INSIGHT_RULES]) {
    for (const expected of ['sure:false', '写真', '一般論', '本人']) assert.ok(prompt.includes(expected));
  }
  assert.ok(TALK_PERSONA.includes('聞き取れなかった'));
  assert.equal(TALK_PERSONA.includes('誰にでもあることとして言ってもよい'), false);
  assert.ok(INSIGHT_RULES.includes('evidenceは空配列'));
});
