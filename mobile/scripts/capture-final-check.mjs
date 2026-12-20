import { chromium, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

// 先に EXPO_OFFLINE=1 EXPO_NO_DOTENV=1 でローカルExpoを起動する。マイクは見本、外部通信は遮断。
const base = 'http://localhost:8103';
const out = new URL('../review/1024_03/', import.meta.url);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined });
const errors = [], external = [], screenshots = [], checks = [];
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'ja-JP', reducedMotion: 'reduce' });
  page.setDefaultTimeout(30000);
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (/^https?:$/.test(url.protocol) && url.origin !== base) { external.push(url.origin + url.pathname); return route.abort(); }
    return route.continue();
  });
  await page.addInitScript(() => {
    const control = { starts: 0, stops: 0, aborts: 0, latest: null,
      emit(name, value = {}) { this.latest?.dispatchEvent(Object.assign(new Event(name), value)); },
      result(text, final) { const row = [{ transcript: text, confidence: 1 }]; row.isFinal = final; this.emit('result', { resultIndex: 0, results: [row] }); },
    };
    class Speech extends EventTarget {
      start() { control.latest = this; control.starts++; }
      stop() { control.stops++; }
      abort() { control.aborts++; this.dispatchEvent(new Event('end')); }
    }
    window.SpeechRecognition = window.webkitSpeechRecognition = Speech;
    window.voiceReview = control;
  });
  const button = name => page.getByRole('button', { name, exact: true });
  const open = async screen => { await page.goto(`${base}/review?screen=${screen}`, { timeout: 120000 }); };
  const assets = async () => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => [...document.images].every(image => image.complete));
  };
  const shot = async (name, locator) => {
    await assets();
    await (locator ?? page).screenshot({ path: fileURLToPath(new URL(`${name}.png`, out)) });
    screenshots.push(`${name}.png`);
  };
  for (const [width, height] of [[390, 844], [375, 667]]) {
    console.log(`確認 ${width}×${height}`);
    await page.setViewportSize({ width, height });
    await open('final-talk');
    const card = page.getByTestId('talk-card');
    await card.waitFor({ timeout: 120000 });
    await card.scrollIntoViewIfNeeded();
    await expect(card).toHaveCount(1);
    await shot(`talk-card-${width}`);
    await button('ゆっくり歩いた、を入れる').click();
    const input = page.getByRole('textbox', { name: 'REMORIに話す', exact: true });
    await expect(input).toHaveValue('ゆっくり歩いた');
    await button('声で話す').click();
    await expect(button('話し終わった')).toBeVisible();
    await expect(button('送る')).toBeDisabled();
    await expect(button('そろそろ結ぶ（短く終える）')).toBeDisabled();
    await expect(button('ゆっくり歩いた、を入れる')).toHaveCount(0);
    await page.evaluate(() => { voiceReview.emit('start'); voiceReview.result('海を見た。', true); voiceReview.result('夕日が', false); voiceReview.result('夕日がきれい。', true); });
    await expect(input).toHaveValue('ゆっくり歩いた 海を見た。夕日がきれい。');
    await shot(`voice-input-${width}`);
    await page.getByTestId('remori-actor').scrollIntoViewIfNeeded();
    await shot(`voice-listening-${width}`);
    await button('話し終わった').click();
    await expect(button('送る')).toBeDisabled();
    await page.evaluate(() => { voiceReview.result('また行きたい。', true); voiceReview.emit('end'); });
    await expect(input).toHaveValue('ゆっくり歩いた 海を見た。夕日がきれい。また行きたい。');
    await button('送る').click();
    await expect(input).toHaveCount(0);
    await page.evaluate(() => voiceReview.result('遅れた結果', true));
    await expect(input).toHaveCount(0);
    assert.equal(await page.evaluate(() => voiceReview.starts), 1);
    checks.push(`${width}: 選択肢は入力のみ、開始待ちと認識中の送信・短縮終了を停止、複数区間と停止時の最終結果を保持、終了後の結果を無視`);

    await open('final-pick'); await button('声で話す').click();
    await expect(button('1番目の写真')).toBeDisabled();
    await button('話し終わった').click();
    await page.evaluate(() => voiceReview.emit('start'));
    assert.ok(await page.evaluate(() => voiceReview.stops) >= 2, '開始前の停止を、遅れたstart通知で解除しない');
    await page.evaluate(() => voiceReview.emit('end'));
    await expect(button('1番目の写真')).toBeEnabled();

    await open('final-page'); await page.getByTestId('trip-page').waitFor();
    await shot(`trip-page-${width}`);
    await page.getByText('「また同じ友だちと、この海を歩きたい。」', { exact: true }).scrollIntoViewIfNeeded();
    await shot(`trip-page-bottom-${width}`);
    await open('final-page-no'); await page.getByTestId('trip-page').waitFor();
    await expect(page.getByText('寄り道の案内係', { exact: true })).toHaveCount(0);
    await expect(page.getByText('「みんなについていった。」', { exact: true })).toBeVisible();
    await shot(`trip-page-no-${width}`);

    await open('final-home'); await page.getByTestId('thread').waitFor();
    await page.getByTestId('thread').scrollIntoViewIfNeeded();
    await expect(page.getByTestId('thread').locator('img')).toHaveCount(2);
    await shot(`thread-${width}`, page.getByTestId('thread'));
    await open('final-home-failed'); await page.getByTestId('now-latest-failed').waitFor();
    await page.getByTestId('now-latest-failed').scrollIntoViewIfNeeded();
    await shot(`now-latest-failed-${width}`);
    checks.push(`${width}: 重い話の旅は写真なし、前の結果があっても最新の作成失敗を表示`);

    await open('final-me'); await page.getByTestId('my-record').waitFor();
    await shot(`me-${width}`);
    await page.getByTestId('how-to').scrollIntoViewIfNeeded();
    await shot(`me-how-to-${width}`);
    for (const [label, tab] of [['旅の思い出を残す', '本'], ['結んだ旅を、もう一度見る', '本'], ['「いまのきみ」を見る', 'REMORI'], ['行った場所を見る', 'マップ']]) {
      await button(label).click();
      await expect(page.getByRole('tab', { name: tab, exact: true })).toHaveAttribute('aria-selected', 'true');
      await page.getByRole('tab', { name: 'じぶん', exact: true }).click();
    }
    checks.push(`${width}: じぶんの記録を表示し、使い方4行から対応するタブへ移動`);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await open('email');
  const email = page.getByRole('textbox', { name: 'メールアドレス', exact: true });
  await email.waitFor();
  for (const [name, value] of [['normal', ''], ['medium', 'short@x.jp'], ['heavy', 'long.address@example.com']]) {
    await email.fill(value);
    const face = await page.getByTestId(`email-sign-face-${name}`).boundingBox();
    const board = await page.getByTestId('email-sign-board').boundingBox();
    assert.ok(Math.abs(board.y + board.height - face.y - { normal: 45, medium: 49, heavy: 57 }[name]) < 2, '看板の下辺が手に乗る');
    await shot(`email-sign-${name}`);
  }
  await button('6桁の数字を送る').click();
  await page.getByTestId('email-sign-face-relief').waitFor();
  await shot('email-sign-relief');

  // 実際のタイマーを進めて開眼→半眼→閉眼→開眼を撮り、設定変更後は動かないことを確認する。
  await page.addInitScript(() => { Math.random = () => 0; });
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  for (const pose of ['normal', 'welcome']) {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(`final-blink-${pose}`);
    const actor = page.getByTestId('remori-actor'); await actor.waitFor(); await assets();
    await page.clock.runFor(800);
    await expect(page.getByTestId('startup-screen')).toHaveCount(0);
    await shot(`blink-${pose}-open`, actor);
    const shown = () => actor.locator('img').evaluateAll(nodes => nodes.filter(node => {
      for (let parent = node; parent; parent = parent.parentElement) if (getComputedStyle(parent).opacity === '0') return false;
      return true;
    }).map(node => node.src));
    // OS設定の反映と画面フォーカスを待ち、実際に描画された絵でコマを判定する。
    const frame = async name => {
      for (let i = 0; i < 500; i++) {
        await page.clock.runFor(20);
        const sources = await shown();
        if (name === 'after' ? sources.length === 1 : sources.some(source => source.includes(`blink-${name}`))) return;
      }
      throw new Error(`${pose}: ${name}の絵が表示されない`);
    };
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await frame('half'); await shot(`blink-${pose}-half`, actor);
    await frame('closed'); await shot(`blink-${pose}-closed`, actor);
    await frame('after'); await shot(`blink-${pose}-after`, actor);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.runFor(6000); await shot(`blink-${pose}-reduced`, actor);
    assert.equal((await shown()).length, 1, '動きを減らす設定では元の絵だけ');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  }
  checks.push('まばたき2姿勢の前後のコマと動きを減らす設定、看板4表情を描画');
  assert.deepEqual(errors, []); assert.deepEqual(external, []);
  await writeFile(new URL('validation.json', out), JSON.stringify({ fixture: true, nativeDevice: false, speechRecognition: 'mock', screenshots, checks, errors, external }, null, 2) + '\n');
  console.log(`完了: ${screenshots.length}枚`);
} finally { await browser.close(); }
