import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { allowedMediaUrl, transcriptSpeech, pcmVolume, sampledFrameTimes, extractMedia, runProcess, createReadingWorker, createAwsReadingWorker, handler } from './reading-worker.mjs';
import { readingLimits, readingMedia, sanitizeReading } from './reading-contract.mjs';

const media = [{ id: 'v1', kind: 'video', durationSec: 4, url: 'https://media.example.invalid/a' }, { id: 'p1', kind: 'photo', url: 'https://media.example.invalid/b' }];
const clip = { durationSec: 4, summary: '青い風車が回る', sure: true, moments: [{ from: 1, to: 3, what: '羽根が回る', energy: 5, sure: true }], best: { from: 1, to: 4 }, face: null, sharp_at: 2, speech: [] };
const photo = { what: '黄色い風車', sure: true, subject: { x: .5, y: .4, w: .5, h: .6 }, detail: { x: .6, y: .4, what: '羽根' }, energy: 3, people: 0, colors: ['#ffff00'] };
const asset = item => ({ id: item.id, kind: item.kind, durationSec: item.kind === 'video' ? 4 : 0, frames: [{ at: 0, path: 'unused.jpg' }], volume: [{ at: 0, db: -12 }], hasAudio: item.kind === 'video', audioPath: item.kind === 'video' ? 'unused.wav' : undefined });

test('写真20枚を受け取り、動画・費用・コマ数の上限は広げない', () => {
  const photos = Array.from({ length: 20 }, (_, index) => ({ id: `p${index + 1}`, kind: 'photo' }));
  assert.equal(readingMedia(photos).length, 20);
  const result = sanitizeReading({ photos: Object.fromEntries(photos.map(item => [item.id, photo])) }, photos);
  assert.equal(Object.keys(result.photos).length, 20);
  assert.deepEqual(result.unread, []);
  const limits = readingLimits({ maxMedia: 100, maxVideos: 10, maxFrames: 500, maxUsd: 20 });
  assert.deepEqual([limits.maxMedia, limits.maxVideos, limits.maxFrames, limits.maxUsd], [20, 3, 120, .15]);
});

test('読み取りの時刻・位置・未知の確かさ・関係の推定を境界で検査する', () => {
  const result = sanitizeReading({ clips: { v1: { ...clip, sure: undefined, summary: '兄弟が遊んでいる', best: { from: -100, to: 100 }, face: { x: -2, y: 5 }, speech: [{ from: 1, to: 2, text: '見本', sure: false }] } }, photos: { p1: { ...photo, people: null } } }, media);
  assert.equal(result.clips.v1.summary, ''); assert.equal(result.clips.v1.sure, false);
  assert.deepEqual(result.clips.v1.best, { from: 0, to: 4 }); assert.deepEqual(result.clips.v1.face, { x: 0, y: 1 });
  assert.equal(result.clips.v1.speech[0].sure, false); assert.equal(result.photos.p1.people, null);
  assert.equal(readingLimits({ maxMs: 999999, maxUsd: 999, maxFrames: 999 }).maxUsd, .15);
});

test('Transcribeの低確信の語は文全体をあやしい扱いにし、句読点だけで確定させない', () => {
  const word = (text, from, to, confidence) => ({ type: 'pronunciation', start_time: String(from), end_time: String(to), alternatives: [{ content: text, confidence: String(confidence) }] });
  const speech = transcriptSpeech({ results: { items: [word('すごい', .2, .7, .98), { type: 'punctuation', alternatives: [{ content: '。' }] }, word('きれい', 1, 1.4, .6), word('だ', 1.4, 1.6, .99)] } });
  assert.deepEqual(speech, [{ from: .2, to: .7, text: 'すごい。', sure: true }, { from: 1, to: 1.6, text: 'きれいだ', sure: false }]);
});

test('実Haikuが返した6秒全尺のbestは山場として採用せず未知に戻す', () => {
  const input = [{ ...media[0], durationSec: 6 }];
  const result = sanitizeReading({ clips: { v1: { ...clip, durationSec: 6, best: { from: 0, to: 6 } } } }, input);
  assert.equal(result.clips.v1.best, null);
  assert.equal(result.clips.v1.summary, clip.summary);
  const valid = sanitizeReading({ clips: { v1: { ...clip, durationSec: 6, best: { from: 1, to: 6 } } } }, input);
  assert.deepEqual(valid.clips.v1.best, { from: 1, to: 6 });
});

test('許可ホストのHTTPSだけを読み、内部URLや他ホスト・転送先を使わない', () => {
  assert.equal(allowedMediaUrl(media[0].url, ['media.example.invalid']).hostname, 'media.example.invalid');
  for (const url of ['http://media.example.invalid/a', 'https://evil.invalid/a', 'https://u:p@media.example.invalid/a', 'https://media.example.invalid:444/a', 'file:///a']) assert.throws(() => allowedMediaUrl(url, ['media.example.invalid']));
});

test('音量を0.5秒ごとに測り、無音は無音のまま残す', () => {
  const silence = Buffer.alloc(32000); assert.equal(pcmVolume(silence, 1).length, 2); assert.equal(pcmVolume(silence, 1)[0].db, -100);
  const pcm = Buffer.alloc(32000); for (let i = 0; i < 16000; i++) pcm.writeInt16LE(16384, i * 2);
  assert.ok(Math.abs(pcmVolume(pcm, 1)[0].db + 6.0206) < .01);
});

test('抽出画像は実PTSの時刻で渡す。VFRを0.5秒刻みに偽装せず、時刻不明を補わない', () => {
  const line = (index, pts) => `[Parsed_showinfo_2 @ 1234] n: ${index} pts: ${pts} pts_time:unused duration: 512`;
  const log = ['[Parsed_showinfo_2 @ 1234] config in time_base: 1/15360, frame_rate: 30/1', line(0, 0), line(1, 8704), line(2, 16896)].join('\n');
  assert.deepEqual(sampledFrameTimes(log, 3, 3), [0, 17 / 30, 33 / 30]);
  for (const bad of ['', log.replace(line(1, 8704), ''), `${log}\n${line(1, 8704)}`, log.replace(line(1, 8704), line(1, -512)), log.replace(line(2, 16896), line(2, 7680))]) {
    assert.throws(() => sampledFrameTimes(bad, 3, 3), /reading_frame_time/);
  }
  assert.throws(() => sampledFrameTimes(log, 3, 1), /reading_frame_time/);
});

test('30秒動画の終わりまで40枚以内で読み、末尾の原音音量も残す', async t => {
  try { await runProcess('ffmpeg', ['-version']); }
  catch (error) { if (error.code === 'ENOENT') return t.skip('ffmpeg unavailable'); throw error; }
  const workspace = await mkdtemp(join(tmpdir(), 'reading-full-clip-'));
  try {
    const source = join(workspace, 'fictional.mkv');
    await runProcess('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-f', 'lavfi', '-i', 'testsrc2=size=96x64:rate=12:duration=30', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=16000:duration=30', '-c:v', 'mpeg4', '-q:v', '8', '-c:a', 'pcm_s16le', '-threads', '1', source]);
    const context = { workspace, limits: readingLimits(), frames: { remaining: 120 }, signal: AbortSignal.timeout(20_000) };
    const extracted = await extractMedia({ id: 'late', kind: 'video' }, context, source);
    assert.equal(extracted.durationSec, 30);
    assert.equal(extracted.frames.length, 40);
    assert.equal(context.frames.remaining, 80);
    assert.equal(extracted.frames[0].at, 0);
    assert.ok(extracted.frames.at(-1).at >= 29.5 && extracted.frames.at(-1).at < 30);
    assert.ok(extracted.frames.every((frame, index) => !index || frame.at > extracted.frames[index - 1].at));
    assert.equal(extracted.volume.length, 60);
    assert.equal(extracted.volume.at(-1).at, 29.5);
    assert.ok(extracted.volume.at(-1).db > -30, '末尾の実音を無音として落とさない');
    const result = sanitizeReading({ clips: { late: { ...clip, ...extracted, best: { from: 27, to: 30 }, sharp_at: 29.5 } } }, [{ id: 'late', kind: 'video', durationSec: 30 }]);
    assert.deepEqual(result.clips.late.best, { from: 27, to: 30 });
    assert.equal(result.clips.late.sharp_at, 29.5);
    assert.equal(result.clips.late.volume.at(-1).at, 29.5);
    const variable = join(workspace, 'fictional-vfr.mkv');
    await runProcess('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-i', source, '-map', '0:v:0', '-vf', "select='not(between(t,5,15))'", '-fps_mode', 'passthrough', '-c:v', 'mpeg4', '-q:v', '8', '-an', '-threads', '1', variable]);
    const vfr = await extractMedia({ id: 'variable', kind: 'video' }, context, variable);
    assert.ok(vfr.frames.length < 40, 'フレームがない区間を複製で埋めない');
    assert.ok(vfr.frames.at(-1).at >= 29.5, 'VFRの隙間の後に枠を使い切らず末尾まで読む');
    assert.ok(vfr.frames.every(frame => frame.at < 5 || frame.at > 15), '実PTSの空白を保つ');
  } finally { await rm(workspace, { recursive: true, force: true }); }
});

test('30秒3本でも120枚と既存料金上限を守り、音声の全尺費用を予約する', async () => {
  const clips = ['a', 'b', 'c'].map(id => ({ id, kind: 'video', durationSec: 30 }));
  const calls = [];
  const worker = createReadingWorker({
    extract: async item => ({ ...asset(item), durationSec: 30, frames: Array.from({ length: 40 }, (_, i) => ({ at: i * .75, path: 'unused.jpg' })) }),
    transcribe: async item => { calls.push(item.id); return [{ from: 27, to: 29, text: '最後の見本', sure: true }]; },
    analyze: async () => ({ clips: Object.fromEntries(clips.map(item => [item.id, { ...clip, best: { from: 27, to: 30 } }])) }),
  });
  const result = await worker({ media: clips });
  assert.equal(result.status, 'ready');
  assert.deepEqual(calls, ['a', 'b', 'c']);
  assert.equal(result.metrics.frames, 120);
  assert.equal(result.metrics.transcribedSeconds, 90);
  assert.ok(result.metrics.estimatedUsd <= .15 && result.metrics.estimatedUsd >= 90 * .0004);
  assert.equal(result.clips.c.speech[0].from, 27);
  calls.length = 0;
  const limited = await worker({ media: clips, limits: { maxUsd: .01 } });
  assert.deepEqual(calls, [], '全尺の予約が収まらなければ有料音声を呼ばない');
  assert.ok(limited.metrics.estimatedUsd <= .01);
});

test('偽物の読取を逐次処理し、AIの架空の台詞と音を採用しない', async () => {
  let running = 0, maximum = 0;
  const worker = createReadingWorker({
    extract: async item => { running++; maximum = Math.max(maximum, running); await Promise.resolve(); running--; return asset(item); },
    transcribe: async () => [{ from: .2, to: 1, text: '確かめる見本', sure: true }],
    analyze: async () => ({ clips: { v1: { ...clip, speech: [{ text: '勝手に作った台詞', sure: true }], hasAudio: false } }, photos: { p1: photo } }),
  });
  const result = await worker({ media });
  assert.equal(result.status, 'ready'); assert.equal(maximum, 1); assert.equal(result.clips.v1.hasAudio, true);
  assert.equal(result.clips.v1.speech[0].text, '確かめる見本'); assert.equal(JSON.stringify(result).includes('勝手に作った台詞'), false);
  assert.ok(result.metrics.estimatedUsd <= .15); assert.equal(result.metrics.transcribedSeconds, 4);
});

test('壊れた解析・媒体失敗・期限・予算超過でも未知として返し一時フォルダを消す', async () => {
  const root = await mkdtemp(join(tmpdir(), 'reading-test-'));
  try {
    for (const mode of ['failure', 'timeout', 'budget']) {
      let calls = 0;
      const worker = createReadingWorker({ tempRoot: root, extract: async item => mode === 'failure' ? Promise.reject(Error('not readable')) : asset(item), analyze: async () => { calls++; return mode === 'timeout' ? new Promise(() => {}) : { clips: { v1: clip } }; } });
      const result = await worker({ media, limits: mode === 'timeout' ? { workerMs: 10 } : mode === 'budget' ? { maxUsd: .000001 } : undefined });
      assert.equal(result.status, 'unavailable'); if (mode !== 'timeout') assert.equal(calls, 0);
      assert.deepEqual(await readdir(root), []);
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('HTTP入口は認証がない呼び出しでAWS初期化をしない', async () => {
  const response = await handler({ headers: {}, body: '{}' }); assert.equal(response.statusCode, 401);
});

test('実物で判明した2点：1つずつ読むので番号を取り違えず、考える分で出力が切れない', async () => {
  const { createAnalyzer } = await import('./reading-worker.mjs');
  const { mkdtemp, writeFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = await mkdtemp(join(tmpdir(), 'analyzer-'));
  const image = join(dir, 'x.jpg'); await writeFile(image, Buffer.from([1, 2, 3]));
  const bodies = [];
  const fake = async (_url, init) => {
    const body = JSON.parse(init.body); bodies.push(body);
    if (bodies.length === 2) return new Response(JSON.stringify({ stop_reason: 'max_tokens', usage: { input_tokens: 7, output_tokens: 1000 }, content: [] }));
    const fence = String.fromCharCode(96).repeat(3);
    return new Response(JSON.stringify({ model: 'claude-haiku-5-5', stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: 'text', text: fence + 'json\n{"what":"読めた","sure":true}\n' + fence }] }));
  };
  const assets = ['a', 'b', 'c'].map(id => ({ id, kind: 'photo', frames: [{ at: 0, path: image }] }));
  const result = await createAnalyzer({ apiKey: 'test', fetch: fake })(assets, { signal: new AbortController().signal, limits: { maxResponseBytes: 1e6 } });
  assert.equal(bodies.length, 3);
  assert.ok(bodies.every(body => body.thinking?.type === 'disabled' && body.max_tokens >= 1000));
  assert.ok(bodies.every(body => body.messages[0].content.filter(part => part.type === 'image').length === 1));
  // 1つ読めなくても残りは使う
  assert.equal(Object.keys(result.photos).length, 2);
  assert.equal(result.usage.inputTokens, 27);
  assert.equal(result.usage.outputTokens, 1010);
  await rm(dir, { recursive: true, force: true });
});

test('全動画の解析が失敗しても抽出成功だけでreadyにせず、失敗の料金を残す', async () => {
  const worker = createReadingWorker({ extract: async item => asset(item), analyze: async () => ({ clips: {}, photos: {}, usage: { model: 'claude-haiku-5-5', inputTokens: 100, outputTokens: 1000 } }) });
  const result = await worker({ media });
  assert.equal(result.status, 'unavailable');
  assert.deepEqual(result.unread, ['v1', 'p1']);
  assert.deepEqual(result.clips, {});
  assert.equal(result.metrics.outputTokens, 1000);
  assert.equal(result.metrics.estimatedUsd, .00051);
});

test('本番の読み取り係は音声認識の有料バケットがなくても作れる', async () => {
  const saved = process.env.REMORI_READING_BUCKET;
  delete process.env.REMORI_READING_BUCKET;
  try { assert.equal(typeof await createAwsReadingWorker(), 'function'); }
  finally { if (saved !== undefined) process.env.REMORI_READING_BUCKET = saved; }
});
