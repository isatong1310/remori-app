import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SourceTextModule, SyntheticModule } from 'node:vm';
import ts from 'typescript';
import * as crypto from 'node:crypto';
import { z } from 'zod';

async function load(path, mocks) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const mod = new SourceTextModule(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  await mod.link(name => {
    if (name === "./storage" && !(name in mocks)) mocks[name] = { mediaStorage: mocks["./clients"].supabase.storage };
    assert.ok(name in mocks, name);
    return new SyntheticModule(Object.keys(mocks[name]), function () { for (const [key, value] of Object.entries(mocks[name])) this.setExport(key, value); });
  });
  await mod.evaluate(); return mod.namespace;
}
const jsonError = (status, error, errorCode) => Response.json({ error, errorCode }, { status });
const request = body => new Request('https://example.test/api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('アプリ登録は本人のREMORIが必要。拒否時はページを作らず、成功時も目次IDだけ返す', async () => {
  let user = null, count = 0, writes = 0;
  const trip = { title: '海', startDate: '2026-01-01', endDate: '2026-01-01', companions: 'solo', placeName: '鎌倉' };
  const query = { select() { return this; }, async eq(_key, owner) { assert.equal(owner, 'owner'); return { count }; } };
  const mod = await load('../../app/api/trips/route.ts', {
    zod: { z }, '@/lib/server/auth': { currentUser: async () => user }, '@/lib/server/clients': { supabase: { from: () => query } },
    '@/lib/server/api': { jsonError, parseBody: async (req, schema) => schema.safeParse(await req.json()) },
    '@/lib/server/trip-registration': { RegisterSchema: z.object({ title: z.string() }), registerAppTrip: async owner => { assert.equal(owner, 'owner'); writes++; return { tripId: 'index_own' }; } },
  });
  const register = (requestId = crypto.randomUUID()) => mod.POST(request({ requestId, trip }));
  assert.equal((await register()).status, 401); assert.equal(writes, 0);
  user = { id: 'owner' }; assert.equal((await register()).status, 409); assert.equal(writes, 0);
  count = 1; assert.equal((await register('invalid')).status, 400); assert.equal(writes, 0);
  const response = await register(); assert.deepEqual(await response.json(), { tripId: 'index_own' });
  assert.equal(response.headers.get('cache-control'), 'private, no-store'); assert.equal(writes, 1);
});

test('タッチのしるしは30分・本人・現在の所有者を確認し、改ざんや末尾の追加を拒否', async () => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'remori-only-test-key';
  const now = Date.now; let time = now(), user = 'owner', owner = true, token;
  Date.now = () => time;
  try {
    const query = { select() { return this; }, eq() { return this; }, async maybeSingle() { return { data: owner ? { id: 'remori' } : null }; } };
    const mod = await load('./remori.ts', { 'server-only': {}, 'node:crypto': crypto, './owners': { ensureOwner() {} }, './clients': { supabase: { from: () => query } }, './auth': { currentUser: async () => user ? { id: user } : null }, 'next/headers': { headers: async () => ({ get: () => token }), cookies: async () => ({ get: () => null }) } });
    const grant = mod.remoriOpenGrant('remori', user); token = grant.token;
    assert.equal(await mod.remoriOpenSeconds(), 1800);
    time += 1799_000; assert.equal(await mod.remoriOpenSeconds(), 1);
    time += 1000; assert.equal(await mod.openedFromRemori(), false);
    time -= 1800_000;
    for (const bad of [grant.token + '.extra', grant.token + 'x', grant.token.replace('remori.', 'other.')]) { token = bad; assert.equal(await mod.openedFromRemori(), false); }
    token = grant.token; user = 'other'; assert.equal(await mod.openedFromRemori(), false);
    user = 'owner'; owner = false; assert.equal(await mod.openedFromRemori(), false);
    owner = true; user = null; assert.equal(await mod.openedFromRemori(), false);
  } finally { Date.now = now; }
});

test('準備だけ目次IDで許可。会話・結ぶ・再訪に使うrequireMemoryはタッチなしでは拒否', async () => {
  let user = 'owner', opened = false, status = 'collecting', reads = 0;
  const mod = await load('./api.ts', {
    'server-only': {}, zod: { z }, './auth': { currentUser: async () => user ? { id: user } : null },
    './home': { resolveIndexPageId: async (u, id) => u === 'owner' && id === 'index_trip' ? 'secret-page' : null },
    './owners': { pageAccess: async id => !user ? { state: 'signedOut' } : id === 'secret-page' ? { state: 'owner', ownerId: user } : { state: 'missing' } },
    './remori': { openedFromRemori: async () => opened }, './memories': { getMemory: async () => { reads++; return { id: 'memory', page_id: 'secret-page', owner_id: user, status }; } },
  });
  assert.equal((await mod.requireMemory('secret-page')).status, 403); assert.equal(reads, 0);
  assert.equal((await mod.requireMemory('index_trip')).status, 404);
  assert.equal((await mod.requireMemory('index_trip', true)).status, 'collecting');
  status = 'served'; assert.equal((await mod.requireMemory('index_trip', true)).status, 403);
  opened = true; assert.equal((await mod.requireMemory('secret-page')).status, 'served');
  user = 'other'; assert.equal((await mod.preparationPage('index_trip')).status, 404);
  user = null; assert.equal((await mod.requireMemory('secret-page')).status, 401);
});

test('viewは登録用の情報だけ返し、ページID・会話・動画をタッチ前に返さない', async () => {
  let opened = false, status = 'collecting', privateReads = 0;
  const mod = await load('../../app/api/p/[pageId]/view/route.ts', {
    '@/lib/server/api': { jsonError, preparationPage: async () => ({ pageId: 'secret-page', ownerId: 'owner' }) },
    '@/lib/server/owners': { getRemoriName: async () => 'リモリ', pageAccess: async () => ({ state: 'owner', ownerId: 'owner', page: { position: 1 } }) },
    '@/lib/server/remori': { openedFromRemori: async () => opened },
    '@/lib/server/memories': { getMemory: async () => ({ id: 'private-memory', page_id: 'secret-page', owner_id: 'owner', title: '旅', status }), listMedia: async () => [], signedViewUrls: async () => new Map() },
    '@/lib/server/page-content': { ownerPageContent: async () => { privateReads++; return { chat: ['private-words'], video: 'private-video' }; } },
  });
  const view = id => mod.GET(new Request('https://example.test'), { params: Promise.resolve({ pageId: id }) });
  const prep = await (await view('index_trip')).json();
  assert.equal(prep.page.id, 'index_trip'); assert.equal(prep.memory.title, '旅');
  assert.equal(privateReads, 0); assert(!JSON.stringify(prep).includes('secret-page')); assert(!JSON.stringify(prep).includes('private-memory'));
  assert.equal((await view('secret-page')).status, 403);
  status = 'served'; assert.equal((await view('index_trip')).status, 403); assert.equal(privateReads, 0);
  opened = true; assert.equal((await (await view('index_trip')).json()).chat[0], 'private-words');
});

test('旅を開くAPIはタッチ前に逆引きせず、別の持ち主の目次IDも拒否', async () => {
  let opened = false, resolves = 0;
  const mod = await load('../../app/api/trips/[tripId]/open/route.ts', {
    '@/lib/server/auth': { currentUser: async () => ({ id: 'owner' }) }, '@/lib/server/api': { jsonError },
    '@/lib/server/remori': { openedFromRemori: async () => opened },
    '@/lib/server/home': { resolveIndexPageId: async (_user, id) => { resolves++; return id === 'index_own' ? 'secret-page' : null; } },
  });
  const open = id => mod.POST(request({}), { params: Promise.resolve({ tripId: id }) });
  assert.equal((await open('index_own')).status, 403); assert.equal(resolves, 0);
  opened = true; assert.equal((await open('index_other')).status, 404);
  assert.deepEqual(await (await open('index_own')).json(), { pageId: 'secret-page' });
});

test('完成動画URLの期限はタッチの残り時間以下。期限後はURLを発行しない', async () => {
  let seconds = 7; const issued = [];
  const query = { select() { return this; }, eq() { return this; }, order() { return this; }, limit() { return this; }, async maybeSingle() { return { data: { status: 'done', output_path: 'private.mp4' } }; } };
  const mod = await load('./memories.ts', { 'server-only': {}, './remori': { remoriOpenSeconds: async () => seconds }, './clients': { supabase: { from: () => query, storage: { from: () => ({ createSignedUrl: async (_path, ttl) => { issued.push(ttl); return { data: { signedUrl: 'signed' } }; } }) } } } });
  await mod.latestVideo('memory'); assert.deepEqual(issued, [7]);
  seconds = 0; await assert.rejects(mod.latestVideo('memory')); assert.deepEqual(issued, [7]);
});

// DBの一意制約とignoreDuplicatesを再現し、途中停止後の再送と7つ目の本を確認。
function registrationDb() {
  const tables = { books: [], pages: [], memories: [] };
  let failMemory = false;
  return { tables, failNextMemory() { failMemory = true; }, from(table) {
    const filters = []; let operation, values, options;
    const run = () => {
      if (operation === 'delete') {
        const removed = tables[table].filter(row => filters.every(([key, value]) => row[key] === value));
        if (removed.some(row => tables.memories.some(memory => memory.page_id === row.id))) return { error: { code: '23503' } };
        tables[table] = tables[table].filter(row => !removed.includes(row)); return { data: removed, error: null };
      }
      if (operation) {
        if (table === 'memories' && failMemory) { failMemory = false; return { error: new Error('interrupted') }; }
        const key = table === 'memories' ? 'page_id' : 'id';
        const exists = tables[table].some(row => row[key] === values[key] || (table === 'pages' && row.book_id === values.book_id && row.position === values.position));
        if (exists && !options?.ignoreDuplicates) return { error: { code: '23505' } };
        if (!exists) tables[table].push({ created_at: new Date().toISOString(), ...values });
        return { data: [], error: null };
      }
      const data = tables[table].filter(row => filters.every(([key, value]) => row[key] === value)).map(row => table === 'books' ? { ...row, pages: tables.pages.filter(p => p.book_id === row.id).map(p => ({ ...p, memories: tables.memories.filter(m => m.page_id === p.id) })) } : table === 'pages' ? { ...row, books: tables.books.find(b => b.id === row.book_id) } : row);
      return { data, error: null };
    };
    const q = { select() { return q; }, eq(k, v) { filters.push([k, v]); return q; }, order() { return q; }, delete() { operation = 'delete'; return q; }, upsert(v, o) { operation = true; values = v; options = o; return q; }, insert(v) { operation = true; values = v; return q; }, async maybeSingle() { const result = run(); return { ...result, data: result.data?.[0] ?? null }; }, then(yes, no) { return Promise.resolve(run()).then(yes, no); } };
    return q;
  } };
}
test('登録の再送で旅を増やさず、6ページの次は次巻。途中停止した同じ登録も再開', async () => {
  const db = registrationDb(); let held = false;
  const mod = await load('./trip-registration.ts', { 'server-only': {}, zod: { z }, './clients': { supabase: db }, './owners': { sha256: value => crypto.createHash('sha256').update(value).digest('hex'), MAX_PAGES_PER_BOOK: 6 }, './auth-proof': { indexPageId: (_owner, page) => `index_${crypto.createHash('sha256').update(page).digest('hex')}` }, '@/lib/trip': { tripMode: () => 'short' }, './locks': { acquireLock: async () => held ? null : (held = true, 'lock'), releaseLock: async () => { held = false; } } });
  const trip = { title: '海', startDate: '2026-01-01', endDate: '2026-01-01', companions: 'solo', placeName: '鎌倉' };
  const first = await mod.registerAppTrip('owner', 'request-1', trip);
  assert.deepEqual(await mod.registerAppTrip('owner', 'request-1', trip), first);
  assert.equal(db.tables.memories.length, 1);
  db.failNextMemory(); await assert.rejects(mod.registerAppTrip('owner', 'request-2', trip));
  await mod.registerAppTrip('owner', 'request-2', trip);
  for (let i = 3; i <= 7; i++) await mod.registerAppTrip('owner', `request-${i}`, trip);
  assert.equal(db.tables.memories.length, 7); assert.equal(db.tables.pages.length, 7); assert.equal(db.tables.books.length, 2);
  assert.deepEqual(db.tables.books.map(b => db.tables.pages.filter(p => p.book_id === b.id).length), [6, 1]);
  const concurrent = await Promise.all([mod.registerAppTrip('owner', 'request-8', trip), mod.registerAppTrip('owner', 'request-9', trip)]);
  assert.equal(concurrent.filter(Boolean).length, 1);
  assert(!JSON.stringify(first).includes(db.tables.pages[0].id));
  // 再送されなかった古い空席だけを回復し、保存済みの旅と確保直後の空席は残す。
  db.failNextMemory(); await assert.rejects(mod.registerAppTrip('owner', 'orphan', trip));
  const abandoned = db.tables.pages.at(-1); abandoned.created_at = '2020-01-01T00:00:00Z';
  db.tables.pages[0].created_at = '2020-01-01T00:00:00Z';
  db.failNextMemory(); await assert.rejects(mod.registerAppTrip('owner', 'recent', trip));
  const recent = db.tables.pages.at(-1);
  await mod.registerAppTrip('owner', 'after-recovery', trip);
  assert(!db.tables.pages.some(page => page.id === abandoned.id));
  assert(db.tables.pages.some(page => page.id === recent.id));
  assert.equal(db.tables.memories.length, 9);
  await mod.registerAppTrip('owner', 'recent', trip); assert.equal(db.tables.memories.length, 10);
});
