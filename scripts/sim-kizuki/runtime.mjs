import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { resolve, dirname, relative } from 'node:path';
import { SourceTextModule, SyntheticModule } from 'node:vm';
import { randomUUID } from 'node:crypto';
import ts from 'typescript';

export const root = resolve(import.meta.dirname, '../..');
export const resultDir = resolve(root, 'docs/inner-design/sim-1030');

// dotenvを使わない。指定された名前の行だけを取り出し、値をログに出さない。
export async function readAnthropicKey() {
  const stream = createReadStream(new URL('../../.env.local', import.meta.url), { encoding: 'utf8', highWaterMark: 1 });
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      const match = line.match(/^\s*ANTHROPIC_API_KEY\s*=\s*(.*?)\s*$/);
      if (match) return match[1].replace(/^(['"])(.*)\1$/, '$2');
    }
  } finally { lines.close(); stream.destroy(); }
  throw Error('ANTHROPIC_API_KEY が見つかりません');
}

export function database() {
  const tables = {};
  const queries = [];
  const db = { tables, queries, from(table) {
    const filters = [], sorts = [];
    let action = 'read', value, one = false, cap = Infinity, conflict;
    const at = (row, key) => key.split(/->>?|\./).reduce((v, k) => v?.[k], row);
    const q = {
      select() { return q; }, eq(k, v) { filters.push(r => at(r, k) === v); return q; },
      neq(k, v) { filters.push(r => at(r, k) !== v); return q; },
      is(k, v) { filters.push(r => (at(r, k) ?? null) === v); return q; },
      in(k, v) { filters.push(r => v.includes(at(r, k))); return q; },
      not(k, _op, v) { filters.push(r => (at(r, k) ?? null) !== v); return q; },
      order(k, options = {}) { sorts.push([k, options.ascending !== false]); return q; },
      limit(n) { cap = n; return q; }, single() { one = true; return q; }, maybeSingle() { one = true; return q; },
      insert(v) { action = 'insert'; value = v; return q; },
      update(v) { action = 'update'; value = v; return q; },
      upsert(v, options = {}) { action = 'upsert'; value = v; conflict = options.onConflict; return q; },
      delete() { action = 'delete'; return q; },
      then(yes, no) { return Promise.resolve().then(() => {
        queries.push({ table, action });
        const rows = tables[table] ??= [];
        let matches = rows.filter(r => filters.every(f => f(r)));
        if (action === 'insert' || action === 'upsert') {
          matches = [];
          for (const entry of Array.isArray(value) ? value : [value]) {
            const keys = (conflict ?? (table === 'trip_cards' ? 'memory_id' : 'id')).split(',');
            const found = rows.find(r => keys.every(k => entry[k] != null && r[k] === entry[k]));
            if (found && action === 'insert') return { data: null, error: { code: '23505' } };
            const id=table==='conversation_messages'?Math.max(0,...rows.map(r=>typeof r.id==='number'?r.id:0))+1:randomUUID();
            const row = found ?? { id, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), asked_memory_id: null, answered_at: null, ...(table === 'kizuki_talks' ? { messages: [], outcome: null } : {}) };
            Object.assign(row, structuredClone(entry));
            if (!found) rows.push(row);
            matches.push(row);
          }
        } else if (action === 'update') matches.forEach(r => Object.assign(r, structuredClone(value)));
        else if (action === 'delete') tables[table] = rows.filter(r => !matches.includes(r));
        for (const [key, asc] of sorts.reverse()) matches.sort((a, b) => (typeof at(a,key)==='number'&&typeof at(b,key)==='number'?at(a,key)-at(b,key):String(at(a, key)).localeCompare(String(at(b, key)))) * (asc ? 1 : -1));
        matches = matches.slice(0, cap).map(row => {
          if (table === 'memories') return { ...row, trip_cards: tables.trip_cards?.find(c => c.memory_id === row.id) ?? null, recipes: tables.recipes?.find(c => c.memory_id === row.id) ?? null };
          if (table === 'carried_questions') return { ...row, kizuki_talks: tables.kizuki_talks?.find(t => t.id === row.talk_id) ?? null, memories: tables.memories?.find(m => m.id === row.asked_memory_id) ?? null };
          return row;
        });
        return { data: structuredClone(one ? matches[0] ?? null : matches), error: null, count: matches.length };
      }).then(yes, no); },
    };
    return q;
  } };
  return db;
}

// 本番のclients.tsは絶対に評価しない。DB/認証/ロックだけを手元の代替にし、プロンプトと検証は本番コードを読む。
export function loader(mocks) {
  const cache = new Map();
  function get(file) {
    const key = resolve(file);
    if (cache.has(key)) return cache.get(key);
    const rel = relative(root, key).replaceAll('\\', '/');
    if (rel.startsWith('../') || rel === 'src/lib/server/clients.ts') throw Error(`読み込み禁止: ${rel}`);
    const pending = readFile(key, 'utf8').then(source => new SourceTextModule(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText, { identifier: key }));
    cache.set(key, pending);
    return pending;
  }
  // 子のlinkはVM自身に任せる。同じ依存へ複数の枝から到達しても二重にlinkしない。
  const link = async (name, parent) => {
      const target = name.startsWith('@/') ? resolve(root, 'src', name.slice(2)) + '.ts' : name.startsWith('.') ? resolve(dirname(parent.identifier), name) + (/\.(?:ts|mjs)$/u.test(name) ? '' : '.ts') : name;
      const mockKey = relative(root, target).replaceAll('\\', '/');
      const mock = mocks[mockKey] ?? mocks[name];
      if (mock || !name.startsWith('.') && !name.startsWith('@/')) {
        if (!mock && !['zod', '@anthropic-ai/sdk/helpers/zod', 'node:crypto'].includes(name)) throw Error(`未許可の依存: ${name}`);
        const exports = mock ?? await import(name);
        return new SyntheticModule(Object.keys(exports), function () { for (const [k, v] of Object.entries(exports)) this.setExport(k, v); });
      }
      return get(target);
  };
  return async file => { const m = await get(resolve(root, file)); if (m.status === 'unlinked') await m.link(link); if (m.status !== 'evaluated') await m.evaluate(); return m.namespace; };
}

export async function budgetClient(round) {
  if (round !== 4) throw Error('今回許可されている有料試験は第4回だけ');
  await mkdir(resultDir, { recursive: true });
  const ledgerPath = resolve(resultDir, 'round-4-usage.json');
  let ledger;
  try { ledger = JSON.parse(await readFile(ledgerPath, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; ledger = []; }
  const usageSource = await readFile(resolve(root, 'src/lib/server/usage.ts'), 'utf8');
  const prices = Object.fromEntries([...usageSource.matchAll(/"(claude-[^"]+)": \{ input: ([\d.]+), output: ([\d.]+), cacheRead: ([\d.]+) \}/g)].map(m => [m[1], { input: +m[2], output: +m[3], cacheRead: +m[4] }]));
  const total = () => ledger.reduce((s, r) => s + r.cost_usd, 0);
  const key = await readAnthropicKey();
  let label = '';
  const save = () => writeFile(ledgerPath, JSON.stringify(ledger, null, 2) + '\n');
  async function call(params) {
    const price = prices[params.model];
    if (!price) throw Error('未登録のモデル価格');
    // UTF-8バイト数を入力トークンの上限として、1時間キャッシュの最大倍率まで先に確保。通信不明時も確保額を残す。
    const reserve = (Buffer.byteLength(JSON.stringify(params), 'utf8') * price.input * 2 + params.max_tokens * price.output) / 1e6;
    if (total() + reserve > 4.95) throw Error(`第4回と判定役の5ドル上限前に停止: ${total().toFixed(6)} + ${reserve.toFixed(6)} USD`);
    const entry = { round, label, at: new Date().toISOString(), model: params.model, cost_usd: reserve, estimated: true };
    ledger.push(entry); await save();
    const payload = { ...params };
    delete payload.betas; delete payload.fallbacks;
    const response = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json', ...(params.betas ? { 'anthropic-beta': params.betas.join(',') } : {}) }, body: JSON.stringify(payload), signal: AbortSignal.timeout(120000) });
    const body = await response.json();
    if (!response.ok) {
      if (response.status >= 400 && response.status < 500) { entry.cost_usd = 0; entry.estimated = false; }
      entry.error = { status: response.status, type: body.error?.type, message: body.error?.message }; await save();
      throw Error(`Anthropic ${response.status}: ${body.error?.message}`);
    }
    const u = body.usage;
    const p = prices[body.model] ?? prices['claude-opus-5-5'];
    const w5 = u.cache_creation?.ephemeral_5m_input_tokens ?? 0, w1 = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
    const wo = Math.max(0, (u.cache_creation_input_tokens ?? 0) - w5 - w1);
    entry.cost_usd = Number(((u.input_tokens * p.input + u.output_tokens * p.output + (u.cache_read_input_tokens ?? 0) * p.input * p.cacheRead + (w5 + wo) * p.input * 1.25 + w1 * p.input * 2) / 1e6).toFixed(6));
    entry.estimated = false; entry.usage = u; entry.model = body.model;
    await save();
    await mkdir(resolve(resultDir, `round-${round}-calls`), { recursive: true });
    await writeFile(resolve(resultDir, `round-${round}-calls`, `${ledger.length}.json`), JSON.stringify({ label, request: params, response: body }, null, 2) + '\n');
    console.log(`${label} $${entry.cost_usd.toFixed(4)} / 全体 $${total().toFixed(4)}`);
    return body;
  }
  const parse = async params => { const r = await call(params); return { ...r, parsed_output: r.stop_reason === 'end_turn' ? JSON.parse(r.content.filter(b => b.type === 'text').map(b => b.text).join('')) : null }; };
  const stream = params => { let onText; return { on(_name, cb) { onText = cb; }, async finalMessage() { const r = await call(params); r.content.filter(b => b.type === 'text').forEach(b => onText?.(b.text)); return r; } }; };
  return { call, parse, setLabel(v) { label = v; }, total, ledger, anthropic: { messages: { parse }, beta: { messages: { stream } } } };
}
