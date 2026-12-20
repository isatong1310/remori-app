import test from 'node:test';
import assert from 'node:assert/strict';
import { loader, database } from '../../../../scripts/sim-kizuki/runtime.mjs';

// AI・DBは手元の代替。カードの読み取りから本番の生成・検査・保存まで動かす。
const pure = loader({});
const anchor = await pure('src/lib/server/kizuki/insight-anchor.ts');
const rules = await pure('src/lib/server/kizuki/insight-rules.ts');
const replyCheck = await pure('src/lib/server/cooking/reply-check.ts');
const confirmation = { reaction: 'yes', label: '段取りの旅', sentence: '整えた予定が自分も気楽に過ごせる時間を作ったのかも', own_words: '' };
const draft = { format: 'finding', metaphor: '', meaning: '山では、支度が自分の休息にもつながったのかも', change: '', sides: ['段取り', '寄り道'], question: '旅先で、段取りと寄り道、どちらを大事にしたい？', matches_pair: 'neither', trips: ['山'], evidence: [{ eventId: 'trip-0', source: 'moment', scene: '茶屋でのひと休み' }] };

async function harness({ selves = [confirmation], replies = [draft], cap = 2 } = {}) {
  const db = database(), requests = [], errors = [], usage = [];
  db.tables.memories = selves.map((_, i) => ({ id: `trip-${i}`, owner_id: 'owner', title: i ? `旅${i}` : '山', status: 'served', start_date: `2026-10-${String(i + 1).padStart(2, '0')}`, companions: 'friends' }));
  db.tables.trip_cards = selves.map((self, i) => ({ memory_id: `trip-${i}`, card: { summary: '友人と歩き、茶屋でゆっくり休んだ', best_moment: '予定の後に茶屋で話をした', happening: '', quotes: [], confirmed_self: self } }));
  db.tables.recipes = selves.map((_, i) => ({ memory_id: `trip-${i}`, created_at: `2026-10-${String(i + 1).padStart(2, '0')}T12:00:00Z` }));
  const load = loader({
    'server-only': {},
    'src/lib/server/clients.ts': { supabase: db, MODELS: { chat: 'claude-opus-5-5', ownerNote: 'claude-sonnet-5-5' }, anthropic: { messages: { parse: async (input, options) => {
      requests.push({ input, options });
      return { model: input.model, stop_reason: 'end_turn', parsed_output: structuredClone(replies[Math.min(requests.length - 1, replies.length - 1)]), usage: {} };
    } } } },
    'src/lib/server/usage.ts': { logUsage: async (...args) => usage.push(args) },
    'src/lib/server/limits.ts': { aiLimitReached: async () => requests.length >= cap ? 'perTrip' : null },
    'src/lib/server/locks.ts': { acquireLock: async () => 'local', releaseLock: async () => {} },
    'src/lib/server/log.ts': { logError: (...args) => errors.push(args) },
    'src/lib/server/owners.ts': { getSelfName: async () => null },
    'src/lib/server/book-summary.ts': { relatedBookText: async () => '' },
    'src/lib/server/cooking/hypothesis-note.ts': { loadHypothesisNote: async () => null },
  });
  const talk = await load('src/lib/server/kizuki/talk.ts');
  const insight = await load('src/lib/server/kizuki/insight.ts');
  return { db, requests, errors, usage, talk, insight };
}

test('本人のyesは文と補足、partly/noは言い直しだけ。未確認・重い話・仮文字は土台にしない', () => {
  assert.deepEqual(anchor.confirmedInsightFromCard(confirmation), { kind: 'confirmed', text: confirmation.sentence });
  assert.equal(anchor.confirmedInsightFromCard({ ...confirmation, own_words: '休むのもみんなと一緒がよかった' }).supplement, '休むのもみんなと一緒がよかった');
  for (const reaction of ['partly', 'no']) {
    const result = anchor.confirmedInsightFromCard({ ...confirmation, reaction, own_words: '自分で終わりを選べる余白がよかった' });
    assert.deepEqual(result, { kind: 'correction', text: '自分で終わりを選べる余白がよかった' });
    assert.equal(anchor.confirmedInsightFromCard({ ...confirmation, reaction }), null);
  }
  assert.equal(anchor.confirmedInsightFromCard({ ...confirmation, reaction: null }), null);
  assert.equal(anchor.confirmedInsightFromCard(null), null);
  for (const text of ['x', '...', '…', 'Ｘ', 'Choose a photo now.', 'つらかった']) {
    assert.equal(anchor.confirmedInsightFromCard({ ...confirmation, sentence: text, label: text }), null);
  }
  assert.deepEqual(anchor.confirmedInsightFromCard({ ...confirmation, sentence: '' }), { kind: 'label', text: confirmation.label });
});

test('本番のカード読取→材料の先頭→Opus生成→検査→保存。引用と回数の制約を保つ', async () => {
  const h = await harness();
  const events = await h.talk.loadEvents('owner');
  assert.equal(events[0].confirmedInsight.text, confirmation.sentence);
  assert.ok(events[0].bookWords.includes(confirmation.sentence), '確認済みの文も出力の引用検査に残す');
  assert.equal(await h.insight.makeInsight('owner'), true, JSON.stringify(h.errors));
  assert.equal(h.requests.length, 1);
  const request = h.requests[0];
  assert.equal(request.input.model, 'claude-opus-5-5');
  assert.equal(request.options.maxRetries, 0);
  const material = h.db.tables.kizuki_talks[0].seed.material;
  assert.match(material[0], /本人が確かめた気づき/);
  assert.equal(JSON.parse(material[2]).anchor.text, confirmation.sentence);
  assert.match(request.input.messages[0].content, /思い出が1つなら、そのときの確かめた気づきを短く言い直すだけ/);
  assert.equal(h.usage[0][0], 'insight');
  assert.equal(h.usage[0][1].model, 'claude-opus-5-5');
  assert.equal(await h.insight.makeInsight('owner'), true);
  assert.equal(h.requests.length, 1, '再度開いても追加生成しない');
});

test('訂正・確認済みの気づきを直近6旅でつなぎ、100旅でも材料が増え続けない', async () => {
  const h = await harness({ selves: [confirmation, { ...confirmation, reaction: 'partly', own_words: '細かな予定と寄り道の両方がほしい' }] });
  const events = await h.talk.loadEvents('owner');
  const rows = anchor.insightAnchorMaterial(events).slice(2).map(JSON.parse);
  assert.deepEqual(rows.map(r => r.anchor.kind), ['correction', 'confirmed']);
  assert.equal(rows[0].anchor.text, '細かな予定と寄り道の両方がほしい');
  assert.doesNotMatch(JSON.stringify(rows[0]), /段取りの旅|整えた予定/);
  const supplement = 'みんなと歩いた道を思い出す。'.repeat(14) + 'でも、ひとりで休む時間が要らないという意味ではない。';
  assert.ok(supplement.length > 150 && supplement.length <= 300);
  const supplemented = anchor.insightAnchorMaterial([{ ...events[0], confirmedInsight: { kind: 'confirmed', text: confirmation.sentence, supplement } }]);
  assert.equal(JSON.parse(supplemented[2]).anchor.supplement, supplement, '本人の補足を150字で切って、末尾の否定を落とさない');
  const sizes = [10, 50, 100].map(n => {
    const many = Array.from({ length: n }, (_, i) => ({ ...events[0], id: `id${String(i).padStart(3, '0')}`, boundAt: String(i).padStart(3, '0'), title: '旅', confirmedInsight: { kind: 'confirmed', text: 'あ'.repeat(1000), supplement: 'い'.repeat(1000) } }));
    const material = anchor.insightAnchorMaterial(many);
    assert.equal(material.length, 8);
    assert.equal(JSON.parse(material[2]).eventId, many.at(-1).id);
    assert.equal(anchor.insightAnchorMaterial([{ ...many[0], heavy: true }]).length, 2);
    return material.join('\n').length;
  });
  assert.equal(new Set(sizes).size, 1);
});

test('いまのきみの各表示欄・根拠の仮文字を本番検査で落とし、空でよい欄は許す', async () => {
  const h = await harness(), events = await h.talk.loadEvents('owner');
  assert.equal(rules.checkInsight(draft, events, { requireEvidence: true }).ok, true);
  for (const value of ['x', '...', '…', 'Ｘ', '\u200b...']) {
    for (const invalid of [
      { ...draft, meaning: value }, { ...draft, metaphor: value, format: 'metaphor' },
      { ...draft, sides: [value, '寄り道'] }, { ...draft, question: value },
      { ...draft, evidence: [{ ...draft.evidence[0], scene: value }] },
      { ...draft, change: value },
    ]) assert.equal(rules.checkInsight(invalid, events, { baseline: true, requireEvidence: true }).ok, false);
  }
  const quoted = { ...draft, meaning: `山では${confirmation.sentence}` };
  assert.equal(rules.checkInsight(quoted, events, { requireEvidence: true }).ok, false, '確認済みでも原文は画面へ引用しない');
});

test('本番makeInsightは仮文字を保存せず最大2回で停止。再確認でも回数を増やさない', async () => {
  const h = await harness({ replies: [{ ...draft, evidence: [{ ...draft.evidence[0], scene: '...' }] }] });
  assert.equal(await h.insight.makeInsight('owner'), false);
  assert.equal(h.requests.length, 2);
  assert.equal(h.usage.length, 2);
  assert.deepEqual(h.db.tables.kizuki_talks[0].outcome, { failed: true });
  assert.equal(await h.insight.makeInsight('owner', true), false);
  assert.equal(h.requests.length, 2);
  const repaired = await harness({ replies: [{ ...draft, meaning: 'x' }, draft] });
  assert.equal(await repaired.insight.makeInsight('owner'), true);
  assert.equal(repaired.requests.length, 2);
});

test('提案の1項目だけが仮文字でも落とす。短い日本語・英字を含む地名は通す', () => {
  const good = { label: '休めた段取り', sentence: confirmation.sentence, inner: '予定の後の休憩について考えた' };
  for (const value of ['x', '...', '…', 'Ｘ', '', '   ']) {
    for (const field of ['label', 'sentence', 'inner']) {
      assert.equal(replyCheck.replyHasInternalInstruction({ content: [{ type: 'tool_use', name: 'propose_insight', input: { ...good, [field]: value } }] }), true);
    }
    assert.equal(replyCheck.replyHasInternalInstruction({ content: [{ type: 'text', text: value }] }), true);
  }
  for (const text of ['うん', '海', '京都のBlue Bottle Coffeeに寄ったんだね。']) assert.equal(replyCheck.replyHasInternalInstruction({ content: [{ type: 'text', text }] }), false);
});

test('logUsageのOpus/Sonnet単価とキャッシュ倍率を本番の計算で確認する', async () => {
  const db = database();
  const usage = await loader({ 'server-only': {}, 'src/lib/server/clients.ts': { supabase: db }, 'src/lib/server/log.ts': { logError: error => { throw error; } } })('src/lib/server/usage.ts');
  for (const [model, cost] of [['claude-opus-5-5', 37.2], ['claude-sonnet-5-5', 18.6]]) {
    await usage.logUsage('insight', { model, usage: { input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 1e6, cache_creation_input_tokens: 2e6, cache_creation: { ephemeral_5m_input_tokens: 1e6, ephemeral_1h_input_tokens: 1e6 } } }, { ownerId: 'owner', memoryId: 'trip' });
    assert.equal(db.tables.ai_usage.at(-1).cost_usd, cost);
    assert.equal(db.tables.ai_usage.at(-1).model, model);
  }
});
