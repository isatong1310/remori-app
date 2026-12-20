import { chromium, expect } from '@playwright/test';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const base = process.env.SELF_TEST_BASE || 'http://localhost:8104';
const out = fileURLToPath(new URL('../review/1029_04/', import.meta.url));
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: process.env.REVIEW_BROWSER || 'msedge' });
const checks = [], errors = [], external = [];
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const video = await readFile(new URL('../assets/review/video.mp4', import.meta.url));
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url.endsWith('/expiry-test.webm')) return route.fulfill({ contentType: 'video/mp4', body: video });
    if (/^https?:/.test(url) && !url.startsWith(base + '/')) { external.push(new URL(url).origin); return route.abort(); }
    return route.continue();
  });
  await page.clock.install({ time: new Date('2026-10-29T03:00:00Z') });
  const button = name => page.getByRole('button', { name, exact: true });
  const open = async mode => {
    await page.goto(`${base}/review?screen=expiry-${mode}`, { waitUntil: 'networkidle', timeout: 120000 });
    await page.getByTestId('startup-screen').waitFor({ state: 'hidden' });
  };
  const shot = name => page.screenshot({ path: `${out}/${name}.png` });
  const expire = async () => {
    await page.clock.fastForward(1801000);
    await expect(button('REMORIの底を読み取る')).toBeVisible();
  };
  const resume = () => button('REMORIの底を読み取る').click();
  const calls = () => page.evaluate(() => globalThis.expiryReview.calls);
  const compose = async text => {
    await expect(page.getByText('あの海で、何を話した？')).toBeVisible();
    if (await button('文字で書く').count()) await button('文字で書く').click();
    await page.getByRole('textbox', { name: 'REMORIに話す' }).fill(text);
  };

  await open('unlinked'); await expect(page.getByTestId('first-steps')).toBeVisible();
  await resume(); await expect(button('このREMORIを、自分のものに')).toBeVisible();
  expect((await calls()).some(c => c.path.endsWith('/link'))).toBe(false);
  await button('このREMORIを、自分のものに').click();
  await page.getByRole('tab', { name: '本', exact: true }).click();
  await expect(button('旅を登録する ＋')).toBeVisible(); await shot('linked-zero');
  checks.push('未接続→所有確認→接続。確認前の書き込みなし。旅0の目次へ');

  for (const count of [0, 1, 6, 7]) {
    await open(`count${count}`); await expect(button('旅を登録する ＋')).toBeVisible();
    await shot(`books-${count}`);
    if (count === 7) { await page.getByRole('tab', { name: '一冊目', exact: true }).click(); await expect(page.getByText('結んだ旅 6 / 6', { exact: true })).toBeVisible(); await page.getByRole('tab', { name: '二冊目', exact: true }).click(); await expect(page.getByText('結んだ旅 1 / 6', { exact: true })).toBeVisible(); }
    await page.getByRole('tab', { name: 'マップ', exact: true }).click(); await shot(`map-${count}`);
    await page.getByRole('tab', { name: 'じぶん', exact: true }).click(); await expect(page.getByText('はる', { exact: true }).first()).toBeVisible();
    await page.getByRole('tab', { name: 'REMORI', exact: true }).click(); await expect(button('REMORIの底を読み取る')).toBeVisible();
    expect((await calls()).some(c => c.path === '/api/home')).toBe(false);
    await resume(); await expect(page.getByTestId('skeleton-home')).toHaveCount(0);
    await expect.poll(async () => (await calls()).filter(c => c.path === '/api/home').length).toBe(1);
    await expire(); await shot(`locked-${count}`);
    checks.push(`${count}旅: タッチ前の目次・マップ・設定、タッチ後のREMORI、30分後の再施錠${count === 7 ? '・2冊の切替' : ''}`);
  }

  await open('prepare'); await expect(button('選んだ 1 つで、REMORI と話す')).toBeVisible();
  await page.clock.fastForward(1801000); await expect(button('選んだ 1 つで、REMORI と話す')).toBeVisible(); await shot('preparation-after-expiry');
  await button('選んだ 1 つで、REMORI と話す').click(); await expect(button('REMORIの底を読み取る')).toBeVisible();
  checks.push('写真選び中の期限切れで準備を閉じない。話す直前だけ再タッチ');

  await open('insight'); await button('ちょっと違う').click();
  await page.getByRole('textbox', { name: 'きみの言葉で' }).fill('景色よりも、友だちと過ごせたことがうれしかった');
  await expire(); await expect(page.getByTestId('insight-card')).toHaveCount(0); await resume();
  await expect(page.getByRole('textbox', { name: 'きみの言葉で' })).toHaveValue('景色よりも、友だちと過ごせたことがうれしかった'); await page.getByRole('textbox', { name: 'きみの言葉で' }).scrollIntoViewIfNeeded(); await shot('insight-resumed');
  checks.push('この旅のあなたへの訂正を、再タッチ後に復元');

  for (const mode of ['chat-pending', 'chat-saved']) {
    await open(mode); await compose('夕方の海で話したこと');
    await button('送る').click(); await expect.poll(async () => (await calls()).filter(c => c.path.endsWith('/chat')).length).toBe(1);
    await expire(); await resume();
    await expect(page.getByText('あの海で、何を話した？')).toBeVisible();
    if (await button('文字で書く').count()) await button('文字で書く').click();
    await expect(page.getByRole('textbox', { name: 'REMORIに話す' })).toHaveValue(mode === 'chat-saved' ? '' : '夕方の海で話したこと');
    expect((await calls()).filter(c => c.path.endsWith('/chat')).length).toBe(1);
    await page.evaluate(() => globalThis.expiryReview.release()); await shot(`${mode}-resumed`);
    checks.push(`${mode}: 応答待ちで期限切れ。保存済みを再送せず、未保存の入力を復元`);
  }

  await open('video'); await expect(page.locator('video')).toHaveCount(1);
  await page.locator('video').evaluate(async element => { element.muted = true; element.loop = true; await element.play(); });
  await expect.poll(() => page.locator('video').evaluate(element => element.paused)).toBe(false);
  await page.getByRole('textbox', { name: 'いまの気持ち' }).fill('また一緒に海へ行きたい');
  await expire(); await expect(page.locator('video')).toHaveCount(0); await shot('video-expired'); await resume();
  await expect(page.getByRole('textbox', { name: 'いまの気持ち' })).toHaveValue('また一緒に海へ行きたい');
  await button('今の気持ちを、話す').click(); await expect(button('今の気持ちを、話す')).toHaveCount(0);
  await expire(); await resume(); await expect(button('今の気持ちを、話す')).toHaveCount(0);
  checks.push('動画再生中の期限切れで再生要素を破棄。再訪の入力を復元し、送信済みなら再送欄を出さない');

  await open('bind'); await button('REMORIに、結ぶ').click();
  await expect.poll(async () => (await calls()).filter(c => c.path.endsWith('/bind')).length).toBe(1);
  await expire(); await page.evaluate(() => globalThis.expiryReview.release());
  await resume(); await expect(page.getByRole('textbox', { name: 'いまの気持ち' })).toBeVisible();
  expect((await calls()).filter(c => c.path.endsWith('/bind')).length).toBe(1); await shot('binding-resumed');
  checks.push('結ぶ応答中の期限切れ。サーバーで完成した状態を再取得し、結ぶを二重送信しない');

  for (const mode of ['talk', 'talk-question']) {
    await open(mode);
    if (mode === 'talk-question') await button('自分の言葉にする').click();
    const field = page.getByRole('textbox', { name: mode === 'talk' ? '話す' : '自分の言葉にする', exact: true });
    const text = mode === 'talk' ? '今度は友だちとゆっくり話したい' : '次の旅でも、誰との時間を大切にしたい？';
    await field.fill(text); await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))); await expect(field).toHaveValue(text);
    await expire(); await expect(field).toHaveCount(0); await resume(); await expect(field).toHaveValue(text); await shot(`${mode}-resumed`);
    await expire(); await expect(field).toHaveCount(0);
    checks.push(`${mode}: 入力中の戻るを抑止、再タッチで復元、2度目の期限も施錠`);
  }
  expect(errors).toEqual([]);
  // 地図タイルは外部接続を遮断したため、地図の実配信とは区別する。
  await writeFile(`${out}/ui-results.json`, JSON.stringify({ checks, errors, external: [...new Set(external)], nativeDevice: false, renderer: 'Expo Web / Edge', note: '認証・NFC・APIは固定データ。動画はローカル素材を実再生。時計で30分境界を進める。地図の外部配信は遮断。' }, null, 2) + '\n');
  console.log(`${checks.length}項目 合格。画面エラー ${errors.length}件`);
} catch (error) { console.error(error); throw error; }
finally { await browser.close(); }
