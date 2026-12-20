import { URL } from 'node:url';
// 固定データの検証専用。AI・DBを呼ばず、実際のTypeScriptの計算を読む。
import { readFile } from 'node:fs/promises';
import { SourceTextModule, SyntheticModule } from 'node:vm';
import ts from 'typescript';
const cache = new Map();
const synthetic = values => new SyntheticModule(Object.keys(values), function () {
  for (const [key, value] of Object.entries(values)) this.setExport(key, value);
});
export async function load(url) {
  const path = String(url);
  if (cache.has(path)) return cache.get(path);
  const mod = new SourceTextModule(ts.transpileModule(await readFile(url, 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  cache.set(path, mod);
  await mod.link(async name => name === 'remotion' ? synthetic({ continueRender() {}, delayRender() {}, staticFile: s => s }) : name.startsWith('.') ? load(new URL(/\.(?:mjs|ts)$/.test(name) ? name : `${name}.ts`, url)) : synthetic(await import(name)));
  return mod;
}
export async function namespace(url) { const mod = await load(url); if(mod.status !== 'evaluated')await mod.evaluate(); return mod.namespace; }
