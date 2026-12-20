import { chromium, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const out = fileURLToPath(new URL(`../review/${process.env.REVIEW_REQUEST ?? '1030_03'}/`, import.meta.url));
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const errors = [], checks = [];
await mkdir(`${out}/after`, { recursive: true });
try {
  for (const [device, width, height, safeTop, safeBottom] of [['iphone', 390, 844, 44, 34], ['android', 412, 915, 24, 24]]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    await page.clock.install({ time: new Date('2026-10-30T03:00:00Z') });
    page.on('pageerror', error => errors.push(error.message));
    const goto = async (mode, scale = 1) => {
      await page.goto(`http://localhost:${process.env.REVIEW_PORT ?? 8108}/review?screen=home-remori-${mode}&safeTop=${safeTop}&safeBottom=${safeBottom}&textScale=${scale}`, { waitUntil: 'networkidle' });
      await expect(page.getByRole('button').first()).toBeVisible();
      await expect(page.getByTestId('startup-screen')).toBeHidden();
    };
    const requests = async path => page.evaluate(path => (window.homeRemoriRequests ?? []).filter(request => request.path.endsWith(path)).length, path);
    await goto('first');
    await expect(page.getByRole('tab', { name: 'ホーム', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('home-remori')).toBeVisible();
    await expect(page.getByText('思い出の本', { exact: true })).toHaveCount(0);
    await page.getByRole('tab', { name: '振り返る', exact: true }).click();
    await expect(page.getByText('きみの最初の旅から、本が始まるよ。')).toBeVisible();
    await page.getByRole('button', { name: 'ホームで、旅を話そう' }).click();
    await expect(page.getByTestId('home-remori')).toBeVisible();
    await page.getByRole('button', { name: '旅を登録する ＋', exact: true }).click();
    await page.getByRole('button', { name: '2026年10月12日', exact: true }).click();
    await page.getByRole('button', { name: 'この日で、次へ' }).click();
    await page.getByRole('button', { name: '友だち', exact: true }).click();
    await page.getByRole('button', { name: '次へ', exact: true }).click();
    await page.getByLabel('地名で探す').fill('鎌倉');
    await page.getByRole('button', { name: 'この場所で、次へ' }).click();
    await page.getByLabel('旅の名前', { exact: true }).fill('秋の寄り道');
    await page.getByRole('button', { name: 'この旅で、はじめる' }).click();
    await expect(page.getByText('本に加えた旅は、あとから消せないよ。')).toBeVisible();
    expect(await requests('/api/trips')).toBe(0);
    await page.keyboard.press('Escape');
    await expect(page.getByLabel('旅の名前', { exact: true })).toHaveValue('秋の寄り道');
    expect(await requests('/api/trips')).toBe(0);
    await page.getByRole('button', { name: 'この旅で、はじめる' }).click();
    await page.getByRole('button', { name: 'この旅を、登録する', exact: true }).click();
    await expect(page.getByRole('button', { name: '写真・動画をひらく ＋', exact: true })).toBeVisible();
    expect(await requests('/api/trips')).toBe(1);
    checks.push(`${device}: スキャン後のホーム、空の本棚、登録確認の取消・入力保持・1回だけの送信`);

    await goto('home');
    expect(await requests('/api/home')).toBe(0);
    await page.getByRole('tab', { name: '振り返る', exact: true }).click();
    await expect(page.getByTestId('memory-bookshelf')).toBeVisible();
    await expect(page.getByRole('button', { name: '旅を登録する ＋', exact: true })).toHaveCount(0);
    const dates = await page.getByTestId('trip-timeline').getByRole('button').allTextContents();
    expect(dates.map(text => text.match(/2026\.\d\d\.\d\d/)[0])).toEqual(['2026.06.12', '2026.09.12', '2026.10.12']);
    await page.getByRole('button', { name: /2026.09.12.*海まで、寄り道の目次/ }).click();
    await expect(page.getByTestId('book-page')).toContainText('海まで、寄り道');
    await page.getByRole('button', { name: 'REMORIと、この旅を開く' }).click();
    await expect(page.getByRole('button', { name: 'REMORIの底を読み取る' })).toBeVisible();
    await expect(page.getByText('予定を決めずに、海まで歩いたよ。')).toHaveCount(0);
    await page.getByRole('button', { name: 'REMORIの底を読み取る' }).click();
    await page.getByRole('button', { name: '話したことを、読み返す' }).click();
    await expect(page.getByText('予定を決めずに、海まで歩いたよ。', { exact: true })).toBeVisible();
    await page.clock.fastForward(30 * 60 * 1000 + 1000);
    await expect(page.getByText('予定を決めずに、海まで歩いたよ。', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'REMORIの底を読み取る' })).toBeVisible();
    await page.clock.runFor(1000);
    await expect(page.locator('.__expo_fast_refresh')).toHaveCount(0);
    await page.screenshot({ path: `${out}/after/${device}-expired.png` });
    await page.getByRole('button', { name: 'REMORIの底を読み取る' }).click();
    await expect(page.getByRole('button', { name: '話したことを、読み返す' })).toBeVisible();
    checks.push(`${device}: 日付順、選んだ旅の一致、未タッチの本文非表示、30分後の本文破棄、再タッチ`);
    await page.clock.resume();

    await goto('bind-error');
    await page.getByRole('button', { name: 'REMORIに、結ぶ', exact: true }).click();
    expect(await requests('/bind')).toBe(0);
    await page.getByRole('button', { name: '戻って、見直す' }).click();
    expect(await requests('/bind')).toBe(0);
    await page.getByRole('button', { name: 'REMORIに、結ぶ', exact: true }).click();
    await page.getByRole('button', { name: 'この旅を、本に加える' }).click();
    await expect(page.getByText('通信を確かめて、もう一度ためしてね。')).toBeVisible();
    await expect(page.getByTestId('shelve-memory')).toHaveCount(0);
    await page.getByRole('button', { name: 'この旅を、本に加える' }).click();
    await expect(page.getByTestId('shelve-memory')).toBeVisible();
    expect(await requests('/bind')).toBe(2);
    checks.push(`${device}: 結ぶ確認の取消は未送信、失敗時は本棚にしまわず再試行できる`);

    await goto('bind-delay');
    await page.getByRole('button', { name: 'REMORIに、結ぶ', exact: true }).click();
    await page.getByRole('button', { name: 'この旅を、本に加える' }).dblclick();
    await expect(page.getByTestId('shelve-memory')).toBeVisible();
    expect(await requests('/bind')).toBe(1);
    checks.push(`${device}: 結ぶ連打でも1回のみ`);

    await goto('flow-bind');
    await page.getByRole('button', { name: 'REMORIに、結ぶ', exact: true }).click();
    await page.getByRole('button', { name: 'この旅を、本に加える' }).click();
    await expect(page.getByTestId('shelve-memory')).toBeVisible();
    await page.getByRole('button', { name: '本棚を見る', exact: true }).click();
    await expect(page.getByRole('tab', { name: '振り返る', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('memory-bookshelf')).toBeVisible();
    await page.getByRole('button', { name: 'REMORIと、この旅を開く' }).click();
    await page.getByRole('button', { name: '本棚', exact: true }).click();
    await expect(page.getByTestId('memory-bookshelf')).toBeVisible();
    checks.push(`${device}: 結んだ後の本棚・再び旅を開いた後の本棚ボタンが同じルート内でも戻れる`);

    for (const mode of ['home', 'shelf', 'register', 'bind', 'bound', 'read']) {
      await goto(mode, 2);
      if (mode === 'register') await page.getByRole('button', { name: 'この旅で、はじめる' }).click();
      if (mode === 'bind') await page.getByRole('button', { name: 'REMORIに、結ぶ', exact: true }).click();
      // textScaleはレイアウト判定だけ。WebにはOSの文字拡大がないので、描画する文字も2倍にする。
      await page.evaluate(() => {
        const nodes = [...document.querySelectorAll('[class*="css-text"],input,textarea')].map(el => ({ el, font: parseFloat(getComputedStyle(el).fontSize), line: parseFloat(getComputedStyle(el).lineHeight) }));
        for (const { el, font, line } of nodes) { el.style.fontSize = `${font * 2}px`; if (Number.isFinite(line)) el.style.lineHeight = `${line * 2}px`; }
      });
      const action = mode === 'home' ? page.getByRole('button', { name: '旅を登録する ＋', exact: true }) : mode === 'shelf' ? page.getByRole('button', { name: 'REMORIと、この旅を開く' }) : mode === 'register' ? page.getByRole('button', { name: 'この旅を、登録する' }) : mode === 'bind' ? page.getByRole('button', { name: 'この旅を、本に加える' }) : mode === 'bound' ? page.getByRole('button', { name: '本棚を見る' }) : page.getByRole('button', { name: '話したことを、読み返す' });
      await action.scrollIntoViewIfNeeded();
      await expect(action).toBeInViewport();
      await page.clock.runFor(1000);
    await expect(page.locator('.__expo_fast_refresh')).toHaveCount(0);
    await page.screenshot({ path: `${out}/after/${device}-${mode}-large.png` });
      const bounds = await action.boundingBox();
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width + 1);
    }
    checks.push(`${device}: 文字2倍の6画面で主要操作までスクロール可能・横切れなし`);
    await page.close();
  }
  expect(errors).toEqual([]);
  await writeFile(`${out}/interaction-results.json`, JSON.stringify({ checks, errors, note: 'Expo Webでの操作検証。実機のNFC・OS操作ではない。' }, null, 2));
  console.log(checks.join('\n'));
} finally { await browser.close(); }
