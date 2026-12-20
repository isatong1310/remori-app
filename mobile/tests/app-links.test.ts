import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { GET } from '../../src/app/.well-known/assetlinks.json/route';

const config = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8')).expo;

test('App Linksの実応答はAndroidパッケージと一致し、JSONで指紋の配列を返す', async () => {
  const response = GET();
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /application\/json/);
  assert.equal(response.headers.get('cache-control'), 'public, max-age=3600');
  const [statement] = await response.json();
  assert.deepEqual(statement.relation, ['delegate_permission/common.handle_all_urls']);
  assert.equal(statement.target.namespace, 'android_app');
  assert.equal(statement.target.package_name, config.android.package);
  assert.equal(config.android.package, 'jp.remori.app');
  assert.ok(statement.target.sha256_cert_fingerprints.length >= 1);
  for (const fingerprint of statement.target.sha256_cert_fingerprints) assert.match(fingerprint, /^(?:[A-F0-9]{2}:){31}[A-F0-9]{2}$/);
  const filter = config.android.intentFilters.find((value: { autoVerify?: boolean }) => value.autoVerify);
  assert.deepEqual(filter.data, ['/p/', '/r/'].map(pathPrefix => ({ scheme: 'https', host: 'remori.jp', pathPrefix })));
});

test('署名指紋の配列に1行足すだけで、既存の指紋を保ったまま実応答へ追加される', async () => {
  const source = readFileSync(new URL('../../src/app/.well-known/assetlinks.json/route.ts', import.meta.url), 'utf8');
  // 試験用の値をメモリ上だけで足す。Playの署名指紋としてファイルには書かない。
  const example = Array(32).fill('11').join(':');
  const added = source.replace(/(const SHA256_FINGERPRINTS: string\[\] = \[)/, `$1\n  "${example}",`);
  assert.notEqual(added, source);
  const exports = {} as { GET: () => Response };
  runInNewContext(ts.transpileModule(added, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports, Response });
  const [before] = await GET().json(), [after] = await exports.GET().json();
  assert.deepEqual(after.target.sha256_cert_fingerprints, [example, ...before.target.sha256_cert_fingerprints]);
});
