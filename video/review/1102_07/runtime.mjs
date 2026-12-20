import { readFile } from 'node:fs/promises';
import { resolve, dirname, relative } from 'node:path';
import { SourceTextModule, SyntheticModule } from 'node:vm';
import { randomUUID } from 'node:crypto';
import ts from 'typescript';
export const root = resolve(import.meta.dirname, '../../..');
// 架空試験専用。DBとモジュール読込みだけを切り出す。鍵読込み・本番接続は持ち込まない。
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
      const target = name.startsWith('@/') ? resolve(root, 'src', name.slice(2)) + (/\.(?:ts|mjs)$/u.test(name) ? '' : '.ts') : name.startsWith('.') ? resolve(dirname(parent.identifier), name) + (/\.(?:ts|mjs)$/u.test(name) ? '' : '.ts') : name;
      const mockKey = relative(root, target).replaceAll('\\', '/');
      const mock = mocks[mockKey] ?? mocks[name];
      if (mock || !name.startsWith('.') && !name.startsWith('@/')) {
        if (!mock && !['zod', '@anthropic-ai/sdk', '@anthropic-ai/sdk/helpers/zod', 'node:crypto'].includes(name)) throw Error(`未許可の依存: ${name}`);
        const exports = mock ?? await import(name);
        return new SyntheticModule(Object.keys(exports), function () { for (const [k, v] of Object.entries(exports)) this.setExport(k, v); });
      }
      return get(target);
  };
  return async file => { const m = await get(resolve(root, file)); if (m.status === 'unlinked') await m.link(link); if (m.status !== 'evaluated') await m.evaluate(); return m.namespace; };
}
