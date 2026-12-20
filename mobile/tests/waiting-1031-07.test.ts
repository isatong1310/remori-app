import test from 'node:test';
import assert from 'node:assert/strict';
import { videoProgress } from '../src/lib/waiting-progress';
import { readChatStream } from '../src/lib/ndjson';
import { completedPrepItems } from '../../src/lib/server/cooking/prep-progress';
import { shelfVideoState } from '../src/lib/shelf-video';
import { type HomeBook } from '../src/lib/home';
import { sendSelection, type LocalMedia } from '../src/lib/collection';
import { ApiError, type CallApi } from '../src/lib/api';
import { type OwnerPage } from '../src/lib/page';
import { type UploadProgress } from '../src/lib/waiting-progress';

function uploadFixture(failRegistration = false) {
  const items: LocalMedia[] = [100, 300].map((size, index) => ({ key: String(index), uri: `file:///${index}.jpg`, name: `${index}.jpg`, size, kind: 'photo', contentType: 'image/jpeg', takenAt: null, durationSec: null }));
  const progress: UploadProgress[] = [], registered: string[] = [];
  let allocations = 0, ordered = false;
  const controller = new AbortController();
  const api = (async (path, options = {}) => {
    if (path.endsWith('/uploads')) return { uploads: [{ path: `memory/${allocations++}.jpg`, signedUrl: 'https://example.invalid/signed' }] };
    if (options.method === 'POST') {
      assert.ok(progress.every(value => value.ratio < 1));
      if (failRegistration) throw new ApiError('offline', 0);
      registered.push(String(registered.length)); return { ok: true };
    }
    if (options.method === 'PATCH') { ordered = true; return { ok: true }; }
    return { state: 'owner', memory: { status: 'collecting' }, media: registered.map(id => ({ id, kind: 'photo', url: '', takenAt: null, durationSec: null })) } as OwnerPage;
  }) as CallApi;
  const send = () => sendSelection({ api, pageId: 'p', draft: { items, order: null }, save: async () => {}, signal: controller.signal,
    put: async (_url, item, _signal, report) => { report?.(item.size / 2, item.size); report?.(item.size, item.size); },
    onProgress: value => { if (value.ratio === 1) assert.equal(ordered, true); progress.push(value); },
  });
  return { send, progress };
}
test('送信はファイル数ではなくバイト数で集計し、登録と並びの完了まで100%にしない', async () => {
  const f = uploadFixture(); await f.send();
  assert.ok(f.progress.some(value => value.current === 1 && value.ratio === .125));
  assert.ok(f.progress.some(value => value.current === 2 && value.ratio === .625));
  assert.equal(f.progress.at(-1)?.ratio, 1);
  assert.ok(f.progress.slice(0, -1).every(value => value.ratio < 1));
});
test('全バイトが届いても登録に失敗した送信を100%にしない', async () => {
  const f = uploadFixture(true); await assert.rejects(f.send());
  assert.equal(f.progress.at(-1)?.ratio, .99);
  assert.ok(f.progress.every(value => value.ratio < 1));
});

test('実測がない・開始直後・停止中には架空の残り時間を出さない', () => {
  const now = Date.parse('2026-10-31T10:00:00Z');
  assert.deepEqual(videoProgress(null, now), { ratio: null, remaining: null });
  for (const progress of [undefined, null, NaN, Infinity, 0, .01]) assert.equal(videoProgress({ status: 'rendering', progress }, now).remaining, null);
  assert.deepEqual(videoProgress({ status: 'rendering', progress: .5, startedAt: new Date(now - 120_000).toISOString() }, now), { ratio: .5, remaining: 2 });
  assert.equal(videoProgress({ status: 'rendering', progress: 1 }, now).ratio, .99);
  assert.deepEqual(videoProgress({ status: 'done', progress: 1 }, now), { ratio: 1, remaining: null });
});
test('写真メモは閉じたJSON項目だけ数え、文中の括弧・引用と分割を誤認しない', () => {
  const source = JSON.stringify({ summary: '"items": [ではない', items: [{ index: 1, scene: '文字 } ] と "引用"' }, { index: 2, scene: '海' }], unknowns: [] });
  const end = source.indexOf('},{') + 1;
  assert.equal(completedPrepItems(source.slice(0, end - 1)).length, 0);
  assert.equal(completedPrepItems(source.slice(0, end)).length, 1);
  assert.equal(completedPrepItems(source).length, 2);
});
test('準備の通信はUTF-8分割・心拍・完了を読み、途中切断と不正な枚数を断る', async () => {
  const read = async (text: string) => {
    const bytes = new TextEncoder().encode(text), events: unknown[] = [];
    await readChatStream(new ReadableStream({ start(controller) { for (const byte of bytes) controller.enqueue(new Uint8Array([byte])); controller.close(); } }), event => events.push(event), undefined, { protocol: 'prep' });
    return events;
  };
  assert.equal((await read('\n{"t":"prep","completed":2,"total":5,"current":2}\n{"t":"done"}\n')).length, 2);
  await assert.rejects(read('{"t":"prep","completed":6,"total":5,"current":2}\n'));
  await assert.rejects(read('{"t":"prep","completed":2,"total":5,"current":2}\n'));
});
test('本棚では結ぶ前の完成・失敗・作成中を混同しない', () => {
  const book = (renderStatus?: string) => ({ pages: [{ status: 'simmering', renderStatus }] }) as HomeBook;
  assert.equal(shelfVideoState(book('rendering')), '動画を作っているよ');
  assert.equal(shelfVideoState(book('queued')), '動画を作っているよ');
  assert.equal(shelfVideoState(book('done')), '動画ができたよ');
  assert.equal(shelfVideoState(book('failed')), '動画づくりを確かめてね');
  assert.equal(shelfVideoState(book()), null);
});
