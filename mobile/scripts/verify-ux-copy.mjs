import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import assert from 'node:assert/strict';

// コメントや開発用見本を除いて、製品の日本語に新しい文言を加えていないか確認する。
const root = fileURLToPath(new URL('../../', import.meta.url));
const base = '5ac2f3f851e302aa55f8da65802b4c403555ba8a';
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true });
const product = path => /\.tsx?$/.test(path) && !path.includes('review');
const paths = git(['ls-tree', '-r', '--name-only', base, 'mobile/src']).trim().split('\n').filter(product);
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
  visit(tree);
  return result;
}
const original = new Set(), current = new Set();
for (const path of paths) {
  for (const word of words(git(['show', `${base}:${path}`]), path)) original.add(word);
  for (const word of words(await readFile(new URL(`../../${path}`, import.meta.url), 'utf8'), path)) current.add(word);
}
const added = [...current].filter(word => !original.has(word));
const removed = [...original].filter(word => !current.has(word));
const result = { base, method: 'TypeScript構文木の日本語リテラル・JSXテキストの集合。コメント・開発用見本は除外。表示順の保証は差分レビューで補う。', files: paths.length, added, removed };
await writeFile(new URL('../review/1028_03/copy-validation.json', import.meta.url), JSON.stringify(result, null, 2) + '\n');
assert.deepEqual(added, [], '製品の日本語を新しく追加しない');
assert.deepEqual(removed, [], '製品の日本語を削除しない');
console.log(`日本語の文言: ${paths.length}ファイルを確認、追加0・削除0`);
