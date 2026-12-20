import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import assert from 'node:assert/strict';
const root = fileURLToPath(new URL('../../', import.meta.url));
const base = '82b526169b0660dd562885d3f15635e6a50b4a96';
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true });
const product = path => /\.tsx?$/.test(path) && !path.includes('review');
function words(source, path) {
  const result = new Set();
  const tree = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  function visit(node) {
    if (ts.isJsxText(node) || ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      const text = node.text.replace(/\s+/g, ' ').trim();
      if (/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(text)) result.add(text);
    }
    ts.forEachChild(node, visit);
  }
  visit(tree); return result;
}
const original = new Set(), current = new Set();
for (const path of git(['ls-tree', '-r', '--name-only', base, 'mobile/src']).trim().split('\n').filter(product)) {
  for (const word of words(git(['show', `${base}:${path}`]), path)) original.add(word);
}
const paths = new Set(git(['ls-files', '--cached', '--others', '--exclude-standard', 'mobile/src']).trim().split('\n').filter(product));
for (const path of paths) for (const word of words(await readFile(new URL(`../../${path}`, import.meta.url), 'utf8'), path)) current.add(word);
const added = [...current].filter(word => !original.has(word)), removed = [...original].filter(word => !current.has(word));
await writeFile(new URL('../review/1028_04/copy-validation.json', import.meta.url), JSON.stringify({ base, method: 'TypeScript構文木で製品の日本語を比較。コメント・開発見本を除外。配置は画面記録で別途確認。', files: paths.size, added, removed }, null, 2) + '\n');
console.log(JSON.stringify({ added, removed }));
assert.deepEqual(added, []); assert.deepEqual(removed, []);
