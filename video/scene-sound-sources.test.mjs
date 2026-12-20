import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sceneSoundLibrary } from './scene-sound-library.mjs';
import { sceneSoundRecipes } from './scene-sound-recipes.mjs';
import { validateSourceRegistry } from './make-scene-sounds.mjs';

const registry = JSON.parse(readFileSync(new URL('./scene-sound-sources.json', import.meta.url), 'utf8'));
const sources = new Map(registry.sources.map(source => [source.id, source]));
const hash = data => createHash('sha256').update(data).digest('hex');

test('出荷する全72音から公式原本と個別の利用条件へたどれ、実ファイルも台帳と一致する', () => {
  let count = 0;
  for (const [activity, entry] of Object.entries(sceneSoundLibrary)) {
    entry.takes.forEach((take, index) => {
      count++;
      const bytes = readFileSync(new URL(`./public/${take.file}`, import.meta.url));
      assert.equal(hash(bytes), take.sha256, `${take.file}: 出荷音と台帳の食い違い`);
      const recipe = sceneSoundRecipes[activity].takes[index];
      assert.deepEqual(take.sourceIds, [...new Set(recipe.layers.map(layer => layer.source))]);
      assert.ok(take.method, '実録・生成・見立ての区別を省略しない');
      for (const id of take.sourceIds) {
        const source = sources.get(id);
        assert.ok(source, `${take.file}: 未登録原本 ${id}`);
        assert.equal(source.license, 'CC0-1.0');
        assert.equal(source.commercialUse, true);
        assert.equal(source.attributionRequired, false);
        assert.equal(source.redistributionAllowed, true);
        assert.match(source.sha256, /^[a-f0-9]{64}$/);
        assert.ok(source.author && source.method);
        assert.equal(new URL(source.sourceUrl).hostname, 'raw.githubusercontent.com');
        assert.ok(source.sourceUrl.includes(`/${source.sourceCommit}/`));
        assert.ok(source.licenseUrl.includes(`/${source.sourceCommit}/`));
        assert.equal(source.termsUrl, 'https://creativecommons.org/publicdomain/zero/1.0/');
        if (source.id.startsWith('opensfx-')) {
          assert.match(source.individualLicenseDeclaration, /License: Creative Commons Zero 1\.0\./);
          assert.match(source.licenseChoiceUrl, /#11-license$/);
          assert.ok(source.originalSourceUrl && source.originalAuthor);
        }
      }
    });
  }
  assert.equal(count, 72);
  assert.doesNotThrow(validateSourceRegistry);
});

test('登録されていない原本は生成前に拒否し、無断ダウンロードや合成の代替をしない', () => {
  const first = sceneSoundRecipes.bus.takes[0].layers[0], original = first.source;
  try {
    first.source = 'unknown-unlicensed-audio';
    assert.throws(validateSourceRegistry, /不明な原本/);
  } finally { first.source = original; }
  const folder = mkdtempSync(join(tmpdir(), 'remori-empty-sound-sources-'));
  try {
    const run = spawnSync(process.execPath, [fileURLToPath(new URL('./make-scene-sounds.mjs', import.meta.url)), '--source-dir', folder], { encoding: 'utf8' });
    assert.notEqual(run.status, 0);
    assert.match(run.stderr, /原本がありません/);
    assert.match(run.stderr, /--download/);
  } finally { rmSync(folder, { recursive: true, force: true }); }
});
