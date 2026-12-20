import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SourceTextModule, SyntheticModule } from 'node:vm';
import ts from 'typescript';
import { z } from 'zod';
import { loader } from '../../../scripts/sim-kizuki/runtime.mjs';
const pure = loader({});
const shelfBooks = await pure('src/lib/server/shelf-books.ts');
const replyCheck = await pure('src/lib/server/cooking/reply-check.ts');
const carried = await pure('src/lib/server/cooking/carried.ts');
const signals = await pure('src/lib/server/cooking/signals.ts');
const quality = await pure('src/lib/server/cooking/quality.ts');
const wordReview = await pure('src/lib/word-review.ts');
const turn = await pure('src/lib/server/cooking/turn.ts');
const materialDialogue = await pure('src/lib/server/cooking/material-dialogue.ts');
const materialHonesty = await pure('src/lib/server/cooking/material-honesty.ts');
const wordMaterials = await pure('src/lib/server/cooking/word-materials.ts');
import * as editingApi from '../../../video/edit-plan.mjs';
const editing = await loader({ '../../../../video/edit-plan.mjs': editingApi })('src/lib/server/cooking/editing.ts');

async function load(path, mocks) {
  mocks = { '@/lib/server/cooking/material-store': { loadMaterialBook: async () => null, saveMaterialBook: async () => {} },
    '@/lib/server/cooking/material-dialogue': materialDialogue, '@/lib/server/cooking/material-honesty': materialHonesty,
    '@/lib/server/cooking/word-materials': wordMaterials, '@/lib/server/cooking/editing': editing, ...mocks };
  mocks = { '@/lib/server/cooking/quality': quality, '@/lib/word-review': wordReview, '@/lib/server/shelf-books': shelfBooks, ...mocks };
  mocks = { '@/lib/server/cooking/reply-check': replyCheck, '@/lib/server/cooking/carried': carried, ...mocks };
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const mod = new SourceTextModule(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  await mod.link(name => {
    assert.ok(name in mocks, name);
    return new SyntheticModule(Object.keys(mocks[name]), function () { for (const [key, value] of Object.entries(mocks[name])) this.setExport(key, value); });
  });
  await mod.evaluate(); return mod.namespace;
}
const jsonError = (status, error, errorCode) => Response.json({ error, errorCode }, { status });
const parseBody = async (request, schema) => schema.safeParse(await request.json());
const request = body => new Request('http://localhost/api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const context = { params: Promise.resolve({ pageId: 'page' }) };

test('会話API：期限内の発言は先に記録し、期限切れで受信を止めても返事の保存まで続ける', async () => {
  let opened = true, finishModel, unlocked;
  const history = [], released = new Promise(resolve => { unlocked = resolve; });
  const modelReply = new Promise(resolve => { finishModel = resolve; });
  const memory = { id: 'memory', owner_id: 'owner', page_id: 'page', status: 'cooking', mode: 'short' };
  const mod = await load('../../app/api/p/[pageId]/chat/route.ts', {
    'next/server': { after() {} }, zod: { z },
    '@/lib/server/clients': { MODEL: 'test', supabase: {}, anthropic: { beta: { messages: { stream: () => ({ on() {}, finalMessage: () => modelReply }) } } } },
    '@/lib/server/usage': { logUsage: async () => {} },
    '@/lib/server/api': { jsonError, parseBody, requireMemory: async () => opened ? memory : jsonError(403, '期限切れ', 'NOT_OPENED') },
    '@/lib/server/memories': { listMedia: async () => [] },
    '@/lib/server/cooking/prep': { contextText: () => '', loadPrep: async () => ({ items: [] }) },
    '@/lib/server/cooking/persona': { MODE_GUIDE: { short: '' }, PERSONA: '' },
    '@/lib/server/cooking/layer-context': { layeredPastText: async () => '' },
    '@/lib/server/cooking/memory-note': { catchUpMemories: async () => {}, rememberTrip: async () => {}, userUtterances: () => [] },
    '@/lib/server/cooking/signals': signals,
    '@/lib/server/cooking/turn': turn,
    '@/lib/server/cooking/visuals': { finishVisuals() {} },
    '@/lib/server/cooking/session-plan': { sessionPlanFor: async () => ({}), sessionPlanText: () => '' },
    '@/lib/server/cooking/tools': { COOKING_TOOLS: [], FinishCookingInput: z.object({ closing: z.string() }), ProposeInsightInput: z.object({}) },
    '@/lib/server/cooking/history': { appendMessage: async (_id, message) => { history.push(message); }, loadHistory: async () => [], pendingToolUses: () => [], REACTION_PREFIX: '', START_TEXT: '' },
    '@/lib/server/locks': { acquireLock: async () => 'lock', releaseLock: async () => unlocked() },
    '@/lib/server/limits': { AI_LIMIT_MESSAGES: {}, aiLimitReached: async () => null },
    '@/lib/server/log': { logError: (...args) => assert.fail(JSON.stringify(args)) },
    '@/lib/server/kizuki/insight': { makeInsight: async () => {} },
  });
  const response = await mod.POST(request({ kind: 'message', text: '夕方の海で話したこと' }), context);
  assert.equal(response.status, 200); assert.equal(history.length, 1);
  assert.equal(history[0].content[0].text, '夕方の海で話したこと');
  opened = false; await response.body.cancel();
  finishModel({ content: [{ type: 'text', text: '聞かせてくれて、ありがとう。' }], stop_reason: 'end_turn' }); await released;
  assert.equal(history.length, 2); assert.equal(history[1].content[0].text, '聞かせてくれて、ありがとう。');
  assert.equal((await mod.POST(request({ kind: 'message', text: '期限後' }), context)).status, 403);
  assert.equal(history.length, 2);
});

test('結ぶAPI：期限内に受けた結びは完成し、期限後は拒否。再タッチ後の再送は二重に結ばない', async () => {
  let opened = true, status = 'simmering', updates = 0, release;
  const pause = new Promise(resolve => { release = resolve; });
  const memory = () => ({ id: 'memory', owner_id: 'owner', page_id: 'page', status });
  const q = { update() { updates++; return q; }, eq() { return q; }, async select() { await pause; status = 'served'; return { data: [{ id: 'memory' }], error: null }; } };
  const mod = await load('../../app/api/p/[pageId]/bind/route.ts', {
    'next/server': { after: () => {} }, '@/lib/server/book-summary': { ensureBookSummary: async () => false },
    zod: { z }, '@/lib/server/clients': { supabase: { from: () => q } },
    '@/lib/server/memories': { latestVideo: async () => ({ status: 'done' }), signedViewUrls: async () => new Map() },
    '@/lib/server/owners': { listOwnerBooks: async () => [{ pages: [{ id: 'page', status, title: '旅', placeName: null, photoPath: null }] }] },
    '@/lib/server/api': { jsonError, parseBody, requireMemory: async () => opened ? memory() : jsonError(403, '期限切れ', 'NOT_OPENED') },
    '@/lib/server/auth-proof': { indexPageId: () => 'index_page' },
  });
  const binding = mod.POST(request({}), context);
  while (!updates) await new Promise(resolve => setImmediate(resolve));
  opened = false; release(); const first = await (await binding).json();
  assert.equal(first.firstTime, true); assert.equal(status, 'served');
  assert.equal((await mod.POST(request({}), context)).status, 403);
  opened = true; const retry = await (await mod.POST(request({}), context)).json();
  assert.equal(retry.firstTime, false); assert.equal(retry.count, 1); assert.equal(updates, 1);
});
