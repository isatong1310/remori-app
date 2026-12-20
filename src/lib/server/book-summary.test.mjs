import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { SourceTextModule, SyntheticModule } from 'node:vm';
import ts from 'typescript';
import { z } from 'zod';
import * as layers from './cooking/memory-layers.ts';
import { loader } from '../../../scripts/sim-kizuki/runtime.mjs';
const pure = loader({});
const evidence = await pure('src/lib/server/kizuki/evidence.ts');
const replyCheck = await pure('src/lib/server/cooking/reply-check.ts');
const shelfBooks = await pure('src/lib/server/shelf-books.ts');

// 本物の関数を動かし、外部AI・DB・開錠だけを差し替える。秘密情報・実データは使わない。
async function load(file, mocks = {}) {
  mocks = { '@/lib/server/kizuki/thread-photos': { threadPhotos: async (_owner, thread) => thread }, ...mocks };
  mocks = { "./evidence": evidence, "../cooking/reply-check": replyCheck, "./hypothesis-note": { loadHypothesisNote: async () => null }, "@/lib/server/cooking/memory-note": { rebuildOwnerNote: async () => null }, ...mocks };
  const source = await readFile(new URL(file, import.meta.url), 'utf8');
  const mod = new SourceTextModule(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  await mod.link(async name => {
    const values = name.startsWith('node:') ? await import(name) : name === 'server-only' ? {} : name.includes('memory-layers') ? layers : mocks[name];
    assert.ok(values, `境界の差し替えが必要: ${name}`);
    return new SyntheticModule(Object.keys(values), function () { for (const [k, v] of Object.entries(values)) this.setExport(k, v); });
  });
  await mod.evaluate();
  return mod.namespace;
}

const card = (reaction = 'yes') => ({ summary: '海辺を歩いた。', best_moment: '夕日を眺めた。', happening: '', expectation_gap: '', companions_side: '', notable: [], quotes: ['急がなくてよかった。'], mood: { word: '', temperature: null }, confirmed_self: { label: reaction === 'yes' ? '寄り道を楽しむ' : '否定した仮説', sentence: 'その場の景色を楽しめた。', reaction, own_words: reaction === 'no' ? '今日は友だちについていった。' : '' } });

function database(tables) {
  const queries = [];
  const db = { tables, queries, fail: null, from(table) {
    const q = { table, filters: [], orders: [], action: 'read', single: false, limit: Infinity };
    const chain = {
      select(columns) { q.columns = columns; return chain; },
      eq(key, value) { q.filters.push(row => key.split('.').reduce((r, k) => r?.[k], row) === value); return chain; },
      neq(key, value) { q.filters.push(row => row[key] !== value); return chain; },
      in(key, values) { q.filters.push(row => values.includes(row[key])); return chain; },
      order(key, options = {}) { q.orders.push([key, options.ascending !== false]); return chain; },
      limit(n) { q.limit = n; return chain; },
      single() { q.single = true; return chain; }, maybeSingle() { q.single = true; return chain; },
      insert(patch) { q.action = 'insert'; q.patch = patch; return chain; },
      update(patch) { q.action = 'update'; q.patch = patch; return chain; },
      then(yes, no) { return (async () => {
        queries.push(q);
        assert.ok(table in tables, `想定外の表（元のログを読まない）: ${table}`);
        const failure = db.fail?.(q); if (failure) return { data: null, error: failure };
        let rows = tables[table].filter(r => q.filters.every(fn => fn(r)));
        rows.sort((a, b) => { for (const [key, ascending] of q.orders) { const result = String(a[key]).localeCompare(String(b[key])); if (result) return result * (ascending ? 1 : -1); } return 0; });
        rows = rows.slice(0, q.limit);
        if (q.action === 'insert') {
          if (tables[table].some(r => r.book_id === q.patch.book_id && r.owner_id === q.patch.owner_id)) return { data: null, error: { code: '23505' } };
          const row = structuredClone(q.patch); tables[table].push(row); rows = [row];
        } else if (q.action === 'update') rows.forEach(r => Object.assign(r, structuredClone(q.patch)));
        if (table === 'books') rows = rows.map(row => ({ ...row, pages: tables.pages.filter(page => page.book_id === row.id) }));
        return { data: structuredClone(q.single ? rows[0] ?? null : rows), error: null };
      })().then(yes, no); },
    };
    return chain;
  } };
  return db;
}

async function bookHarness({ size = 6, failAI = false, reply, limit = false } = {}) {
  const tables = {
    books: [{ id: 'book', owner_id: 'owner', label: 'app:v1' }],
    pages: Array.from({ length: size }, (_, i) => ({ id: `p${i}`, book_id: 'book', position: i + 1, memories: { id: `m${i}`, page_id: `p${i}`, owner_id: 'owner', created_at: `2026-10-${String(i + 1).padStart(2, '0')}T00:00:00Z`, title: `旅${i}`, status: 'served', trip_cards: { card: card(), updated_at: '2026-10-29T00:00:00Z' } } })),
    get memories() { return this.pages.flatMap(page => page.memories ? [page.memories] : []); },
    book_summaries: [],
  };
  const db = database(tables), calls = [], usage = [];
  const owners = await loader({ 'server-only': {}, 'src/lib/server/clients.ts': { supabase: db }, 'src/lib/server/auth.ts': { currentUser: async () => null } })('src/lib/server/owners.ts');
  let locked = false;
  const mod = await load('./book-summary.ts', {
    './owners': owners, './shelf-books': shelfBooks,
    zod: { z }, '@anthropic-ai/sdk/helpers/zod': { zodOutputFormat: () => ({}) },
    './clients': { supabase: db, MODELS: { bookSummary: 'test-model' }, anthropic: { messages: { parse: async input => {
      calls.push(input); if (failAI) throw Error('通信失敗');
      return reply ? reply(tables) : { parsed_output: { text: '海辺をゆっくり歩いた、6つの旅だったね。', sources: ['m0', 'm5'] } };
    } } } },
    './usage': { logUsage: async (...args) => usage.push(args) }, './limits': { aiLimitReached: async () => limit },
    './locks': { acquireLock: async () => { if (locked) return null; locked = true; return 'token'; }, releaseLock: async () => { locked = false; } },
    './log': { logError() {} },
  });
  return { mod, tables, db, calls, usage, owners };
}

test('6つとも結び、カードがそろったときだけ1回作る。再送・同時要求でも原本は不変', async () => {
  const h = await bookHarness(), original = structuredClone(h.tables.pages);
  const results = await Promise.all([h.mod.ensureBookSummary('owner', 'book'), h.mod.ensureBookSummary('owner', 'book')]);
  assert.ok(results.includes(true));
  assert.equal(h.calls.length, 1); assert.equal(h.usage.length, 1);
  assert.equal(h.calls[0].model, 'test-model'); assert.equal(h.usage[0][0], 'book_summary');
  assert.equal(await h.mod.ensureBookSummary('owner', 'book'), true);
  assert.equal(h.calls.length, 1); assert.deepEqual(h.tables.pages, original);
  assert.match(await h.mod.readBookSummary('owner', 'book'), /6つ/);
  assert.equal(await h.mod.readBookSummary('other-owner', 'book'), null);
});

test('5旅・未結び・カード欠落・別人・重複した旅では生成しない', async () => {
  for (const change of [h => h.tables.pages.pop(), h => { h.tables.pages[5].memories.status = 'simmering'; }, h => { h.tables.pages[5].memories.trip_cards = null; }, h => { h.tables.pages[5].memories.owner_id = 'other'; }, h => { h.tables.pages[5].memories.id = 'm4'; }]) {
    const h = await bookHarness(); change(h);
    assert.equal(await h.mod.ensureBookSummary('owner', 'book'), false); assert.equal(h.calls.length, 0);
  }
});

test('通信失敗は3回まで回復可能。上限・未適用DBではAIを呼ばない', async () => {
  const h = await bookHarness({ failAI: true });
  for (let i = 0; i < 5; i++) assert.equal(await h.mod.ensureBookSummary('owner', 'book'), false);
  assert.equal(h.calls.length, 3); assert.equal(h.tables.book_summaries[0].state, 'failed');
  const limited = await bookHarness({ limit: true }); await limited.mod.ensureBookSummary('owner', 'book'); assert.equal(limited.calls.length, 0);
  const missing = await bookHarness(); missing.db.fail = q => q.table === 'book_summaries' ? { code: '42P01' } : null;
  assert.equal(await missing.mod.ensureBookSummary('owner', 'book'), false); assert.equal(missing.calls.length, 0);
});

test('再試行終了のまとめは待ち状態にせず、材料が変わればまた準備できる', async () => {
  const h = await bookHarness({ failAI: true });
  await h.mod.ensureBookSummary('owner', 'book');
  assert.equal(await h.mod.readBookSummary('owner', 'book'), null);
  await h.mod.ensureBookSummary('owner', 'book');
  await h.mod.ensureBookSummary('owner', 'book');
  assert.equal(await h.mod.readBookSummary('owner', 'book'), undefined);
  const stored = h.tables.book_summaries[0];
  stored.state = 'pending'; stored.updated_at = new Date().toISOString();
  assert.equal(await h.mod.readBookSummary('owner', 'book'), null, '3回目の生成中は待てる');
  stored.updated_at = '2020-01-01';
  assert.equal(await h.mod.readBookSummary('owner', 'book'), undefined, '3回目が停止したままなら待たせない');
  h.tables.pages[0].memories.trip_cards.updated_at = '2026-10-30T00:00:00Z';
  assert.equal(await h.mod.readBookSummary('owner', 'book'), null, '新しい材料には以前の上限を持ち越さない');
});

test('途中停止は待ってから再試行。古い応答・別の旅の引用・長すぎる出力を保存しない', async () => {
  const h = await bookHarness();
  const material = await h.mod.bookMaterial('owner', 'book');
  h.tables.book_summaries.push({ book_id: 'book', owner_id: 'owner', source_version: material.version, state: 'pending', attempts: 1, claim_token: 'old', updated_at: new Date().toISOString() });
  assert.equal(await h.mod.ensureBookSummary('owner', 'book'), false); assert.equal(h.calls.length, 0);
  h.tables.book_summaries[0].updated_at = '2020-01-01';
  assert.equal(await h.mod.ensureBookSummary('owner', 'book'), true); assert.equal(h.calls.length, 1);
  for (const result of [{ text: 'x'.repeat(901), sources: ['m0'] }, { text: '他人の旅', sources: ['other'] }, null]) {
    const bad = await bookHarness({ reply: () => ({ parsed_output: result }) });
    assert.equal(await bad.mod.ensureBookSummary('owner', 'book'), false); assert.equal(bad.usage.length, 1);
    assert.equal(bad.tables.book_summaries[0].summary, null);
  }
  const moved = await bookHarness({ reply: tables => { tables.pages.pop(); return { parsed_output: { text: '古い材料', sources: ['m0'] } }; } });
  assert.equal(await moved.mod.ensureBookSummary('owner', 'book'), false);
  const superseded = await bookHarness({ reply: tables => { tables.book_summaries[0].claim_token = 'newer'; return { parsed_output: { text: '遅れた応答', sources: ['m0'] } }; } });
  assert.equal(await superseded.mod.ensureBookSummary('owner', 'book'), false); assert.equal(superseded.tables.book_summaries[0].summary, null);
});

test('カードを直したら古いまとめを読まず、原本を変えずにまとめを作り直せる', async () => {
  const h = await bookHarness(); await h.mod.ensureBookSummary('owner', 'book');
  h.tables.pages[0].memories.trip_cards.card.confirmed_self.reaction = 'no';
  assert.equal(await h.mod.readBookSummary('owner', 'book'), null);
  assert.equal(await h.mod.ensureBookSummary('owner', 'book'), true); assert.equal(h.calls.length, 2);
});

test('次の本が途中なら直近の完成本を1冊だけ参照する。本人が指定した昔の旅では別の本へ広げない', async () => {
  const h = await bookHarness(); await h.mod.ensureBookSummary('owner', 'book');
  h.tables.books.push({ id: 'next-book', owner_id: 'owner', label: 'app:v1' });
  h.tables.pages.push({ id: 'p-next', book_id: 'next-book', position: 1, memories: { id: 'next-trip', page_id: 'p-next', owner_id: 'owner', status: 'cooking', created_at: '2026-11-01T00:00:00Z' } });
  assert.match(await h.mod.relatedBookText('owner', 'next-trip'), /6つの旅/);
  assert.equal(await h.mod.relatedBookText('owner', 'next-trip', false), '');
  assert.equal(await h.mod.relatedBookText('other-owner', 'next-trip'), '');
});

async function bindHarness(h) {
  h.tables.media = []; h.tables.render_jobs = [];
  const after = [], photos = { signedViewUrls: async () => new Map(), latestVideo: async () => ({ status: 'done' }) };
  const home = await load('./home.ts', { './owners': h.owners, './shelf-books': shelfBooks,
    './memories': photos, './auth-proof': { indexPageId: (_owner, id) => `index_${id}` } });
  const route = await load('../../app/api/p/[pageId]/bind/route.ts', {
    zod: { z }, '@/lib/server/clients': { supabase: h.db }, '@/lib/server/owners': h.owners,
    '@/lib/server/shelf-books': shelfBooks, '@/lib/server/memories': photos,
    '@/lib/server/api': {
      requireMemory: async id => structuredClone(h.tables.memories.find(memory => memory.page_id === id && memory.owner_id === 'owner')) ?? Response.json({}, { status: 404 }),
      parseBody: async (request, schema) => schema.safeParse(await request.json()), jsonError: (status, error) => Response.json({ error }, { status }),
    },
    '@/lib/server/auth-proof': { indexPageId: (_owner, id) => `index_${id}` },
    'next/server': { after: callback => after.push(callback) }, '@/lib/server/book-summary': h.mod,
  });
  return { after, home: () => home.homeBooks('owner'), bind: async id => {
    const response = await route.POST(new Request('http://localhost/bind', { method: 'POST', body: '{}' }), { params: Promise.resolve({ pageId: id }) });
    assert.equal(response.status, 200); return response.json();
  } };
}

function splitPhysicalBooks(h) {
  h.tables.books.push({ id: 'next-book', owner_id: 'owner', label: 'app:v1', linked_at: '2026-10-02', title: '次の本' });
  h.tables.books[0].linked_at = '2026-10-01';
  h.tables.pages.slice(6).forEach((page, i) => { page.book_id = 'next-book'; page.position = i + 1; });
}

test('旧本の旅を混ぜても6つ目と7つ目の結ぶ応答・本棚・まとめが同じ6旅になる', async () => {
  const h = await bookHarness({ size: 7 }); splitPhysicalBooks(h);
  h.tables.books.unshift({ id: 'old', owner_id: 'owner', linked_at: '2026-09-01', title: '古い本' });
  h.tables.pages[0].book_id = 'old';
  h.tables.pages[5].memories.status = 'simmering'; h.tables.pages[6].memories.status = 'simmering';
  const physicalPages = () => h.tables.pages.map(({ id, book_id, position }) => ({ id, book_id, position }));
  const original = structuredClone(physicalPages());
  const b = await bindHarness(h), sixth = await b.bind('p5'), seventh = await b.bind('p6'), books = await b.home();
  assert.equal(sixth.count, 6); assert.equal(seventh.count, 1);
  assert.deepEqual(sixth.trips.map(t => t.pageId), books[0].pages.map(p => p.id));
  assert.deepEqual(seventh.trips.map(t => t.pageId), books[1].pages.map(p => p.id));
  assert.deepEqual(books.map(book => book.pages.map(p => p.position)), [[1, 2, 3, 4, 5, 6], [1]]);
  assert.deepEqual((await h.mod.bookMaterial('owner', 'old')).sources.map(s => s.id), ['m0', 'm1', 'm2', 'm3', 'm4', 'm5']);
  assert.equal(await h.mod.bookMaterial('owner', 'book'), null);
  await Promise.all(b.after.map(run => run())); assert.equal(h.calls.length, 1);
  assert.match(await h.mod.relatedBookText('owner', 'm5', false), /6つ/);
  assert.equal(await h.mod.relatedBookText('owner', 'm6', false), '');
  assert.deepEqual(physicalPages(), original);
});

test('未結びの旅を消すと7つ目が6ページ目になる。まとめと応答は詰めた6旅だけ', async () => {
  const h = await bookHarness({ size: 7 }); splitPhysicalBooks(h);
  h.tables.pages[1].memories.status = 'collecting';
  h.tables.pages[6].memories.status = 'simmering';
  h.tables.pages[1].memories = null;
  const b = await bindHarness(h), result = await b.bind('p6'), books = await b.home();
  assert.equal(result.count, 6); assert.equal(books[0].pages[5].id, 'index_p6');
  assert.deepEqual(result.trips.map(t => t.pageId), books[0].pages.map(p => p.id));
  assert.deepEqual((await h.mod.bookMaterial('owner', 'book')).sources.map(s => s.id), ['m0', 'm2', 'm3', 'm4', 'm5', 'm6']);
  assert.equal(books[1].title, '次の本'); assert.equal(books[1].pages.length, 0);
});

test('同時に2旅を結んでも本棚と同じ対象を返し、まとめは一度だけ。再送はお祝いしない', async () => {
  const h = await bookHarness();
  h.tables.pages.slice(4).forEach(page => { page.memories.status = 'simmering'; });
  const b = await bindHarness(h), results = await Promise.all([b.bind('p4'), b.bind('p5')]);
  const books = await b.home();
  for (const result of results) {
    assert.equal(result.firstTime, true); assert.equal(result.count, 6);
    assert.deepEqual(result.trips.map(trip => trip.pageId), books[0].pages.map(page => page.id));
  }
  await Promise.all(b.after.map(run => run())); assert.equal(h.calls.length, 1);
  assert.equal((await b.bind('p5')).firstTime, false);
});

test('同じ旅への同時再送は一度だけ初回扱い。別の本の6つ目と7つ目も混ぜない', async () => {
  const h = await bookHarness({ size: 7 }); splitPhysicalBooks(h);
  h.tables.pages.slice(5).forEach(page => { page.memories.status = 'simmering'; });
  const b = await bindHarness(h), results = await Promise.all([b.bind('p5'), b.bind('p5'), b.bind('p6')]);
  assert.deepEqual(results.map(r => r.count), [6, 6, 1]);
  assert.equal(results.slice(0, 2).filter(r => r.firstTime).length, 1);
  await Promise.all(b.after.map(run => run())); assert.equal(h.calls.length, 1);
});

test('旧区切りのまとめは対象が変われば読まずに再生成。変わらない6旅は再利用し、本人の言葉は不変', async () => {
  const h = await bookHarness({ size: 13 }); splitPhysicalBooks(h);
  // 前の未結びの旅が消えると、後の完成本にも詰め直しが及ぶ。
  h.tables.books.push({ id: 'third', owner_id: 'owner', label: 'app:v1', linked_at: '2026-10-03' });
  h.tables.pages[12].book_id = 'third'; h.tables.pages[12].position = 1;
  h.tables.pages[0].memories.status = 'collecting';
  const material = await h.mod.bookMaterial('owner', 'next-book');
  h.tables.book_summaries.push({ book_id: 'next-book', owner_id: 'owner', state: 'ready', source_version: material.version,
    summary: { text: '以前の6つ', sources: ['m6'] }, attempts: 1, claim_token: 'old' });
  assert.equal(await h.mod.ensureBookSummary('owner', 'next-book'), true); assert.equal(h.calls.length, 0);
  h.tables.pages[0].memories = null;
  const originals = structuredClone(h.tables.memories);
  assert.equal(await h.mod.readBookSummary('owner', 'next-book'), null);
  assert.deepEqual((await h.mod.bookMaterial('owner', 'next-book')).sources.map(s => s.id), ['m7', 'm8', 'm9', 'm10', 'm11', 'm12']);
  // 応答を材料内のIDにする。入力の本人の言葉は書き換えない。
  const parsed = h.mod.BookSummarySchema.parse({ text: '新しい6つ', sources: ['m7'] });
  const regen = await bookHarness({ reply: () => ({ parsed_output: parsed }) });
  regen.tables.books = h.tables.books; regen.tables.pages = h.tables.pages; regen.tables.book_summaries = h.tables.book_summaries;
  assert.equal(await regen.mod.ensureBookSummary('owner', 'next-book'), true);
  assert.equal(await regen.mod.readBookSummary('owner', 'next-book'), '新しい6つ');
  assert.deepEqual(h.tables.memories, originals);
});

test('描画用の架空の応答も本棚・結ぶの実関数で作る', async () => {
  const fixtures = {};
  for (const count of [3, 6, 7]) {
    const h = await bookHarness({ size: count }); splitPhysicalBooks(h);
    h.tables.books.unshift({ id: 'old', owner_id: 'owner', linked_at: '2026-09-01', title: '家族と歩いた旅' });
    h.tables.pages[0].book_id = 'old';
    h.tables.pages[count - 1].memories.status = 'simmering';
    const b = await bindHarness(h), result = await b.bind(`p${count - 1}`), books = await b.home();
    const book = books.find(book => book.pages.some(page => page.id === `index_p${count - 1}`));
    fixtures[count] = { home: { books, bookCount: books.length, reflection: null, remoriName: 'リモリ', selfName: 'はる', kizuki: null }, result,
      volume: book.volume, position: book.pages.find(page => page.id === `index_p${count - 1}`).position };
  }
  const directory = new URL('../../../mobile/review/1031_10/', import.meta.url);
  await mkdir(directory, { recursive: true });
  await writeFile(new URL('fixtures.json', directory), JSON.stringify(fixtures, null, 2) + '\n');
});

test('訂正された仮説は派生カードに戻さず、旧版ノートの読取では未確認の変化を除く', () => {
  const raw = card('no'), copy = structuredClone(raw), safe = layers.safeCard(raw);
  assert.equal(safe.confirmed_self.label, ''); assert.equal(safe.confirmed_self.sentence, ''); assert.match(safe.confirmed_self.own_words, /友だち/);
  assert.doesNotMatch(layers.cardText(raw), /否定した仮説/); assert.deepEqual(raw, copy);
  assert.doesNotMatch(layers.cardText({ ...raw, summary: '否定した仮説が残った旧カード' }), /否定した仮説/);
  assert.deepEqual(layers.boundedNote({ tendencies: [{ text: '旧版の推測', trips: ['a', 'b'] }], changes: [] }), { tendencies: [], changes: [] });
  const note = layers.boundedNote({ version: 2, tendencies: [{ text: '旧版で確かめた姿', trips: ['海', '山'] }], changes: ['未確認の変化'] });
  assert.equal(note.tendencies.length, 1); assert.deepEqual(note.changes, []);

});

test('たとえ話・いまのきみ・本の生成も、10・50・100旅で過去の材料が増えない', async t => {
  const signals = await load('./cooking/signals.ts');
  const shapes = await load('./kizuki/shapes.ts', { '../cooking/signals': signals });
  const insight = await load('./kizuki/insight-rules.ts', { zod: { z }, '../cooking/signals': signals, './shapes': shapes });
  const book = await bookHarness();
  const source = await book.mod.bookMaterial('owner', 'book');
  const measurements = [];
  for (const n of [10, 50, 100]) {
    const events = Array.from({ length: n }, (_, i) => ({ id: `e${i}`, title: '旅', date: '2026-10-01', boundAt: '2026-10-29', together: 'solo', axes: null, keepReason: '海を眺めた。', confirmedSelf: null, happening: '', heavy: false, bookWords: [] }));
    const material = shapes.materialLines({ shape: 'keep', aboutId: 'e0', previous: null, avoid: [] }, events);
    const text = shapes.seedText({ memoryVersion: 2, material });
    const old = Array.from({ length: n }, () => ({ metaphor: 'たとえ'.repeat(200), trips: Array(100).fill('昔の旅'), reaction: 'yes' }));
    old.push({ metaphor: '否定したたとえ', trips: ['昔'], reaction: 'no' });
    const insightText = insight.insightMaterial(material, old);
    assert.match(insightText, /否定したたとえ/);
    assert.match(insightText, /くり返さない/);
    assert.equal(shapes.seedText({ material: ['旧版の全旅の材料'] }), '');
    measurements.push({ trips: n, talkCharacters: text.length, insightCharacters: insightText.length, bookCharacters: book.mod.bookPrompt(source.sources).length });
  }
  for (const key of ['talkCharacters', 'insightCharacters', 'bookCharacters']) assert.equal(new Set(measurements.map(m => m[key])).size, 1);
  t.diagnostic(JSON.stringify(measurements));
});

test('旅10・50・100件：実際の会話用入力はカード2件＋ノート＋1冊で一定、全文ログを読まない', async t => {
  const measurements = [];
  for (const count of [10, 50, 100]) {
    const memories = Array.from({ length: count }, (_, i) => ({ id: `m${i}`, owner_id: 'owner', title: `旅${String(i).padStart(3, '0')}`, start_date: `2026-${String(Math.floor(i / 28) + 1).padStart(2, '0')}-${String(i % 28 + 1).padStart(2, '0')}`, end_date: '2026-01-01', status: 'served' }));
    const full = { ...card(), summary: '海'.repeat(20000), notable: Array(100).fill('山'.repeat(1000)), quotes: Array(100).fill('波'.repeat(240)) };
    const db = database({ memories, trip_cards: memories.map(m => ({ memory_id: m.id, card: full })), owner_notes: [{ owner_id: 'owner', note: { version: 2, tendencies: Array(100).fill({ text: '確かめた姿'.repeat(20), trips: ['旅000', '旅001'] }), changes: [] } }] });
    const related = [];
    const mod = await load('./cooking/layer-context.ts', {
      '../clients': { supabase: db }, '../owners': { getSelfName: async () => 'はる' },
      './past': { DONE_STATUSES: ['served'], pickNeighbor: trips => ({ trip: trips.at(-1), before: true }) },
      '../book-summary': { relatedBookText: async (owner, memory) => { related.push([owner, memory]); return '本'.repeat(1200); } },
    });
    const text = await mod.layeredPastText({ id: 'current', owner_id: 'owner' }, ['旅000のことを思い出した。']);
    const cards = db.queries.filter(q => q.table === 'trip_cards');
    assert.equal(cards.length, 2); assert.equal(related.length, 1); assert.deepEqual(related[0], ['owner', 'm0']);
    assert.ok(text.length <= 8200); assert.doesNotMatch(text, /旅005/);
    const unmentioned = await mod.layeredPastText({ id: 'current', owner_id: 'owner' }, ['こんにちは']);
    assert.doesNotMatch(unmentioned, /本人が名前を出した昔の旅/);
    measurements.push({ trips: count, characters: text.length, utf8Bytes: Buffer.byteLength(text), cards: cards.length, books: 1 });
  }
  assert.ok(Math.max(...measurements.map(m => m.characters)) - Math.min(...measurements.map(m => m.characters)) <= 1);
  t.diagnostic(JSON.stringify(measurements));
});

test('ホームAPIは開錠前にまとめ・ノート・DBを読まない', async () => {
  let opened = false, authenticated = true, reads = 0;
  const afters = [];
  const mod = await load('../../app/api/home/route.ts', {
    '@/lib/server/api': { jsonError: (status, error) => Response.json({ error }, { status }) },
    '@/lib/server/auth': { currentUser: async () => authenticated ? { id: 'owner' } : null },
    '@/lib/server/remori': { openedFromRemori: async () => opened },
    '@/lib/server/home': { homeBooks: async () => { reads++; return [{ id: 'book', volume: 1, pages: Array(6).fill({ status: 'served' }) }]; } },
    '@/lib/server/owners': { getSelfName: async () => null, getRemoriName: async () => null },
    '@/lib/server/reflection': { readOwnerReflection: async () => null },
    '@/lib/server/kizuki/self': { kizukiHome: async () => null },
    '@/lib/server/kizuki/insight': { makeInsight: async () => {} },
    '@/lib/server/book-summary': { readBookSummary: async owner => { assert.equal(owner, 'owner'); reads++; return '本文'; }, ensureBookSummary: async () => {} },
    'next/server': { after: fn => afters.push(fn) },
  });
  assert.equal((await mod.GET()).status, 403); assert.equal(reads, 0);
  authenticated = false; assert.equal((await mod.GET()).status, 401); assert.equal(reads, 0);
  authenticated = true; opened = true;
  const response = await mod.GET(); assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.deepEqual((await response.json()).bookSummary, { volume: 1, text: '本文' }); assert.equal(reads, 2);
});

test('まとめの表が未導入・再試行終了ならホームを開き、準備中カードと生成の再試行を出さない', async () => {
  for (const failure of [{ code: '42P01' }, { code: 'PGRST205' }, new Error('読み取り失敗'), null, undefined]) {
    const afters = [];
    let generations = 0;
    const mod = await load('../../app/api/home/route.ts', {
      '@/lib/server/api': { jsonError: (status, error) => Response.json({ error }, { status }) },
      '@/lib/server/auth': { currentUser: async () => ({ id: 'owner' }) },
      '@/lib/server/remori': { openedFromRemori: async () => true },
      '@/lib/server/home': { homeBooks: async () => [{ id: 'book', volume: 1, pages: Array(6).fill({ status: 'served' }) }] },
      '@/lib/server/owners': { getSelfName: async () => null, getRemoriName: async () => null },
      '@/lib/server/reflection': { readOwnerReflection: async () => null },
      '@/lib/server/kizuki/self': { kizukiHome: async () => null },
      '@/lib/server/kizuki/insight': { makeInsight: async () => {} },
      '@/lib/server/book-summary': {
        readBookSummary: async () => { if (failure) throw failure; return failure; },
        ensureBookSummary: async () => { generations++; },
      },
      'next/server': { after: fn => afters.push(fn) },
    });
    const response = await mod.GET();
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.books.length, 1);
    assert.deepEqual(data.bookSummary, failure === null ? { volume: 1, text: null } : null);
    for (const after of afters) await after();
    assert.equal(generations, failure === null ? 1 : 0);
  }
});
