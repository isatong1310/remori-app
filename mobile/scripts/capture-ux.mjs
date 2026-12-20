import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const phase = process.argv.includes('--before') ? 'before' : 'after';
const focus = process.argv.includes('--focus');
const stressOnly = process.argv.includes('--stress');
const base = 'http://localhost:8098';
const out = new URL(process.env.REVIEW_OUTPUT || `../review/1028_03/${phase}/`, import.meta.url);
// 終了する検証の子プロセスとしてのみ起動し、成功・失敗とも終了させる。
const server = spawn(process.execPath, [fileURLToPath(new URL('../node_modules/expo/bin/cli', import.meta.url)), 'start', '--web', '--port', '8098', '--max-workers', '2'], {
  windowsHide: true, stdio: 'pipe', env: { ...process.env, EXPO_OFFLINE: '1', EXPO_NO_DOTENV: '1', EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '', CI: '1' },
});
server.stdout.on('data', () => {});
server.stderr.on('data', data => process.stderr.write(data));
let browser;
const screenshots = [], errors = [], external = [], checks = [];
try {
  await mkdir(out, { recursive: true });
  let ready = false;
  for (let i = 0; i < 180; i++) {
    try { if ((await fetch(base, { signal: AbortSignal.timeout(2000) })).ok) { ready = true; break; } } catch {}
    if (server.exitCode !== null) throw Error('Expoが終了しました');
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert.ok(ready, 'Expoの起動');
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, channel: process.platform === 'win32' ? 'msedge' : undefined, args: ['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'ja-JP', reducedMotion: 'reduce' });
  await page.clock.setFixedTime(new Date('2026-10-23T03:00:00Z'));
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = route.request().url();
    if (/^https?:/.test(url) && !url.startsWith(`${base}/`)) { external.push(url); return route.abort(); }
    return route.continue();
  });
  const button = name => page.getByRole('button', { name, exact: true });
  const scaleText = async scale => {
    if (scale === 1) return;
    await page.evaluate(scale => {
      // WebはOSのDynamic Typeを持たないため、既存の見本と同じ方法で文字を拡大する。
      const rows = [...document.querySelectorAll('[class*="css-text"],input,textarea')].filter(el => !el.dataset.uxScaled).map(el => ({ el, font: parseFloat(getComputedStyle(el).fontSize), line: parseFloat(getComputedStyle(el).lineHeight) }));
      for (const { el, font, line } of rows) { el.dataset.uxScaled = 'true'; el.style.fontSize = `${font * scale}px`; if (Number.isFinite(line)) el.style.lineHeight = `${line * scale}px`; }
    }, scale);
  };
  const open = async (screen, scale = 1) => {
    await page.goto(`${base}/review?screen=${screen}&textScale=${scale}`);
    await page.locator('[role="button"], [role="tab"], input').first().waitFor({ timeout: 60000 });
    // 本体が裏に描画されても起動画面は残るため、覆いが外れるまで待つ。
    await page.getByTestId('startup-screen').waitFor({ state: 'hidden', timeout: 60000 });
    await page.evaluate(() => document.fonts.ready);
    await scaleText(scale);
  };
  const shot = async name => {
    await page.getByTestId('startup-screen').waitFor({ state: 'hidden' });
    await page.waitForFunction(() => [...document.images].every(image => image.complete));
    // フォントとSVGの読み込み直後は一部のタブが未描画のため、描画の反映も待つ。
    await page.waitForTimeout(350);
    await page.screenshot({ path: fileURLToPath(new URL(`${name}.png`, out)) }); screenshots.push(name);
  };
  const reach = async locator => {
    await locator.scrollIntoViewIfNeeded();
    const visible = await locator.evaluate(el => {
      const box = el.getBoundingClientRect();
      let left = 0, top = 0, right = innerWidth, bottom = innerHeight;
      for (let parent = el.parentElement; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent), rect = parent.getBoundingClientRect();
        if (['auto', 'scroll', 'hidden'].includes(style.overflowY)) { top = Math.max(top, rect.top); bottom = Math.min(bottom, rect.bottom); }
        if (['auto', 'scroll', 'hidden'].includes(style.overflowX)) { left = Math.max(left, rect.left); right = Math.min(right, rect.right); }
      }
      return box.left >= left - 1 && box.top >= top - 1 && box.right <= right + 1 && box.bottom <= bottom + 1;
    });
    assert.ok(visible, '操作をスクロール領域の内側まで表示できる');
  };
  const stress = async () => {
    await page.setViewportSize({ width: 320, height: 568 });
    for (const [screen, action] of [['ux-first', 'REMORIをつなぐ'], ['email', 'Googleで続ける'], ['ux-now', 'ちょっと違う'], ['ux-me', '呼び名を変える']]) {
      console.log(`文字3.2倍: ${screen}`);
      await open(screen, 3.2); await reach(button(action)); await shot(`${screen}-3.2x-320`);
      const bounds = await button(action).evaluate(el => {
        const box = el.getBoundingClientRect();
        return [...el.querySelectorAll('[class*="css-text"]')].map(text => { const child = text.getBoundingClientRect(); return child.left >= box.left - 1 && child.right <= box.right + 1 && child.top >= box.top - 1 && child.bottom <= box.bottom + 1; });
      });
      assert.ok(bounds.every(Boolean), `${screen}: 操作内の文字が枠からはみ出さない`);
    }
    checks.push('320×568・文字3.2倍で初回・Google・いまのきみ・呼び名の操作へ到達、文字が操作枠内');
  };
  capture: {
  if (stressOnly) { await stress(); break capture; }
  if (focus) {
    for (const [width, height] of [[390, 844], [375, 667]]) {
      await page.setViewportSize({ width, height }); await open('ux-books');
      await page.getByRole('tab', { name: '一冊目', exact: true }).click();
      await page.getByText(/あと\dページ、旅を結べるよ/).scrollIntoViewIfNeeded();
      await shot(`selected-book-${width}`);
    }
    await open('ux-intro', 2); await reach(button('つぎへ')); await button('つぎへ').click(); await scaleText(2);
    await shot('intro-advanced-2x');
    await page.setViewportSize({ width: 320, height: 568 });
    await open('email', 3.2); await button('Googleで続ける').scrollIntoViewIfNeeded(); await shot('email-3.2x-320');
    await open('ux-first', 3.2); await page.getByText('REMORIをつなぐ', { exact: true }).scrollIntoViewIfNeeded(); await shot('ux-first-3.2x-320');
    break capture;
  }
  for (const [width, height] of [[390, 844], [375, 667]]) {
    console.log(`${phase}: ${width}×${height}`);
    await page.setViewportSize({ width, height });
    for (const mode of ['first', 'remori-only', 'books', 'me', 'now', 'map']) { await open(`ux-${mode}`); await shot(`${mode}-${width}`); }
    await open('ux-books');
    await page.getByRole('tab', { name: '一冊目', exact: true }).click();
    await page.getByText(/あと\dページ、旅を結べるよ/).scrollIntoViewIfNeeded();
    await shot(`selected-book-${width}`);
    if (phase === 'after') assert.equal(await page.getByText('あと5ページ、旅を結べるよ', { exact: true }).count(), 1);
    await open('ux-intro');
    for (let i = 1; i <= 5; i++) {
      await shot(`intro-${i}-${width}`);
      if (i < 5) await button('つぎへ').click();
    }
    await open('ux-duplicate-name');
    await button('この名前で、はじめる').click();
    await page.waitForTimeout(400);
    await shot(`duplicate-name-${width}`);
  }
  await page.setViewportSize({ width: 375, height: 667 });
  for (const screen of ['ux-first', 'ux-books', 'ux-me', 'ux-now', 'email']) {
    await open(screen, 2);
    if (screen === 'email') await reach(button('Googleで続ける'));
    if (screen === 'ux-now') await reach(button('ちょっと違う'));
    await shot(`${screen}-2x`);
  }
  await open('ux-runtime-error'); await page.getByRole('alert').waitFor(); await shot('status-error');
  if (phase === 'after') {
    await button('もう一度、確かめる').click();
    await page.getByText('きみの本', { exact: true }).waitFor();
    assert.equal(await page.getByRole('alert').count(), 0); checks.push('初回の状態取得失敗→再試行→本棚');
    // 初回の3つの項目からスキャンでき、取消後に所有権を変更しない。
    await open('ux-runtime-first');
    await button('REMORIをつなぐ').click(); await button('やめる').click();
    await button('REMORIをつなぐ').waitFor();
    assert.equal(await page.evaluate(() => globalThis.uxReview.calls.filter(c => c.path.endsWith('/link')).length), 0);
    await button('REMORIをつなぐ').click();
    await button('このREMORIを、自分のものに').waitFor(); await shot('remori-confirm');
    await button('このREMORIを、自分のものに').click();
    await page.getByTestId('now-empty').waitFor(); await shot('remori-first-open');
    await page.getByRole('tab', { name: '本', exact: true }).click();
    await button('本をつなぐ').waitFor(); await shot('next-book');
    await button('本をつなぐ').click(); await button('やめる').waitFor(); await button('やめる').click();
    checks.push('REMORI登録の取消・確認後だけ登録・残る本の項目からスキャン');

    await open('ux-runtime-name');
    await page.getByRole('textbox', { name: 'きみの名前を教えて', exact: true }).fill('あおい');
    await shot('self-name'); await button('これで呼んでね').click();
    await button('REMORIをつなぐ').waitFor();
    await open('ux-duplicate-name'); await button('この名前で、はじめる').click();
    await button('この日で、次へ').waitFor();
    assert.equal(await page.getByRole('textbox', { name: 'きみの名前を教えて', exact: true }).count(), 0);
    checks.push('ログイン直後の名前入力・本の登録で入力済みの名前を再質問しない');
    await open('ux-skipped-name'); await button('あとで').click(); await button('この名前で、はじめる').click();
    await button('この日で、次へ').waitFor();
    assert.equal(await page.getByRole('textbox', { name: 'きみの名前を教えて', exact: true }).count(), 0);
    await open('ux-fresh-name'); await button('この名前で、はじめる').click();
    await page.getByRole('textbox', { name: 'きみの名前を教えて', exact: true }).fill('あおい');
    await shot('name-from-book'); await button('これで呼んでね').click(); await button('この日で、次へ').waitFor();
    checks.push('名前をあとでにした人には再質問せず、本から初めて入った未設定の人には質問');

    await open('ux-intro', 2);
    await reach(button('つぎへ')); await button('つぎへ').click(); await scaleText(2);
    const heading = page.getByRole('heading').first();
    const scrollTop = await heading.evaluate(el => {
      let parent = el.parentElement;
      while (parent && !['auto', 'scroll'].includes(getComputedStyle(parent).overflowY)) parent = parent.parentElement;
      return parent?.scrollTop;
    });
    assert.equal(scrollTop, 0, '説明の次ページが先頭から始まる');
    await shot('intro-advanced-2x');
    const backBox = await button('戻る').boundingBox(); assert.ok(backBox.width >= 44 && backBox.height >= 44);
    await button('戻る').click(); await page.getByText('はじめに（1/5）', { exact: true }).waitFor();
    await button('とばす').click(); await button('ログインして始める').waitFor();
    checks.push('文字2倍で説明の次へ・戻る・とばす、戻るボタン44×44以上');

    // HTTP失敗からの復帰と、遅れて届くホーム応答を期限切れ後に表示しないこと。
    await open('ux-runtime-home-error');
    await page.getByRole('alert').waitFor(); await shot('home-error');
    await page.evaluate(() => { globalThis.uxReview.delay = 1500; });
    await button('もう一度、確かめる').click();
    await page.evaluate(() => globalThis.uxReview.expire());
    await button('REMORIの底を読み取る').waitFor(); await page.waitForTimeout(1700);
    assert.equal(await page.getByTestId('now-card').count(), 0); await shot('expired');
    await page.evaluate(() => { globalThis.uxReview.delay = 0; globalThis.uxReview.forbidden = true; });
    await button('REMORIの底を読み取る').click();
    await button('ログアウトして、別のメールでログイン').waitFor(); await shot('other-remori');
    await button('ログアウトして、別のメールでログイン').click();
    await button('ログインして始める').waitFor();
    assert.equal(await page.getByTestId('now-card').count(), 0); checks.push('期限切れ後の遅延応答を破棄・他人のREMORIの拒否・ログアウトで画面破棄');

    for (const scene of ['book-confirm', 'other-book', 'scan-ios', 'scan-android', 'code']) { await open(scene); await shot(scene); }
    await open('email');
    await page.getByRole('textbox').fill('invalid'); await button('6桁の数字を送る').click();
    await page.getByRole('alert').waitFor(); await shot('email-error');
    await page.getByRole('textbox').fill('you@example.com'); await button('6桁の数字を送る').click();
    await page.getByRole('textbox', { name: '届いた6桁の数字' }).waitFor();
    await page.getByRole('textbox', { name: '届いた6桁の数字' }).fill('12345'); assert.equal(await button('ログインする').isDisabled(), true);
    await page.getByRole('textbox', { name: '届いた6桁の数字' }).fill('123456'); assert.equal(await button('ログインする').isEnabled(), true);
    await button('メールを変える').click(); checks.push('メール形式エラー・6桁判定・メールへ戻る（認証は見本）');

    await open('09');
    assert.equal(await button('この日で、次へ').isDisabled(), true);
    await page.getByRole('button', { name: /2026年10月15日/ }).click(); await button('1日ふやす').click(); await shot('register-date');
    await button('この日で、次へ').click(); await button('友だち').click(); await shot('register-companions');
    await button('次へ').click(); await page.getByRole('textbox', { name: '地名で探す' }).fill('鎌倉'); await button('探す').click();
    await page.getByText('ピンの場所：鎌倉・由比ヶ浜', { exact: false }).waitFor(); await shot('register-place');
    await button('この場所で、次へ').click(); await page.getByRole('textbox', { name: '旅の名前' }).fill('海まで、寄り道'); await shot('register-title');
    await button('戻る').click(); assert.equal(await page.getByRole('textbox', { name: '地名で探す' }).inputValue(), '鎌倉・由比ヶ浜');
    await button('この場所で、次へ').click(); assert.equal(await page.getByRole('textbox', { name: '旅の名前' }).inputValue(), '海まで、寄り道');
    await button('この旅で、はじめる').click(); await button('旅から、帰ってきたよ').waitFor(); await shot('registered');
    await button('旅から、帰ってきたよ').click(); await button('写真・動画をひらく ＋').waitFor();
    checks.push('旅の4段階を操作・戻っても入力保持・登録から写真選択へ');

    await open('media-offline'); await button('写真・動画をひらく ＋').click();
    await button('もう一度、送る').waitFor(); await shot('media-offline'); await button('もう一度、送る').click();
    await button('もう一度、送る').waitFor({ state: 'hidden' }); await shot('media-retried');
    await button('選んだ 1 つで、REMORI と話す').click();
    await open('13'); await button('2番目を動かす').click(); await button('前へ').click(); await shot('media-order');
    checks.push('選ぶ：切断後に同じ選択を再送・写真の並べ替え・話すへ');

    await open('talk-live'); if (await button('文字で書く').count()) await button('文字で書く').click(); await page.getByRole('textbox', { name: 'REMORIに話す' }).fill('海の時間を、覚えていたい'); await button(await button('送る').count() ? '送る' : '話す').click();
    await page.getByText('ゆっくり、聞いているよ。', { exact: true }).waitFor(); await shot('talk');
    await open('talk-offline'); if (await button('文字で書く').count()) await button('文字で書く').click(); await page.getByRole('textbox', { name: 'REMORIに話す' }).fill('戻してほしい言葉'); await button(await button('送る').count() ? '送る' : '話す').click();
    await page.waitForFunction(() => document.querySelector('[aria-label="REMORIに話す"]').value === '戻してほしい言葉'); await shot('talk-error');
    await open('17'); await button('ちょっと違う').click(); await page.getByRole('textbox', { name: 'きみの言葉で' }).fill('一緒にいた人が、大切だった。'); await shot('trip-insight');
    await button('この気持ちで、伝える').click(); await page.getByText('動画をつくっているよ', { exact: true }).waitFor();
    checks.push('話す：受信・失敗時の入力復元・この旅のあなたの言い直し');

    await open('19'); await shot('video-making'); await button('できたか、確かめる').click(); await button('このページに、結ぶ').waitFor();
    await open('bind-error'); await button('このページに、結ぶ').click(); await page.getByText('うまく結べなかったみたい。もう一度ためしてね', { exact: true }).waitFor(); await shot('bind-error');
    await button('このページに、結ぶ').click(); await button('結んだ旅を見る').waitFor(); await shot('bound');
    await button('結んだ旅を見る').click(); await page.getByText('結んだ、3つの旅。', { exact: true }).waitFor(); await shot('milestone');
    checks.push('結ぶ：作成待ちの再確認・失敗から再試行・結んだ画面・3つの旅');

    await open('23-failed'); await button('話したことを、読み返す').click(); await page.getByText('きみの答え：合ってる', { exact: true }).waitFor(); await shot('talk-log');
    await button('話したことを、閉じる').click(); await page.getByRole('textbox', { name: 'いまの気持ち' }).fill('今も大切。');
    await button('今の気持ちを、話す').click(); await page.getByText('うまく受け取れなかったよ。もう一度ためしてね', { exact: true }).waitFor();
    assert.equal(await page.getByRole('textbox', { name: 'いまの気持ち' }).inputValue(), '今も大切。'); await shot('revisit-error');
    await button('今の気持ちを、話す').click(); await page.getByText('聞かせてくれて、ありがとう。', { exact: false }).waitFor(); await shot('revisit-done');
    checks.push('また出会う：話したことの開閉・失敗時の入力保持・再送');

    await open('23-video'); await page.locator('video').evaluate(async video => { window.uxVideo = video; await video.play(); });
    await page.waitForFunction(() => document.querySelector('video').currentTime > .1); await shot('video');
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForURL(`${base}/`); assert.equal(await page.locator('video').count(), 0); assert.equal(await page.evaluate(() => window.uxVideo.paused), true);
    checks.push('本の動画は背景化で停止・画面を破棄');

    await open('ux-now'); await button('合ってる').click(); await page.getByText('きみの答え：合ってる', { exact: true }).waitFor();
    await button('この問いを持っていく').click(); await page.getByText('次の旅を話すとき、この問いをまた聞くね。', { exact: true }).waitFor(); await shot('now-answered');
    await page.getByRole('tab', { name: 'マップ', exact: true }).click(); await page.getByTestId('home-map').waitFor();
    assert.equal(await page.locator('video').count(), 0); await shot('map-final');
    checks.push('いまのきみの反応と問い・マップの目次に動画と会話の入口なし');

    await stress();
  }
  }
  assert.deepEqual(errors, []); assert.deepEqual(external, []);
  await writeFile(new URL(focus ? 'focus-validation.json' : stressOnly ? 'stress-validation.json' : 'validation.json', out), JSON.stringify({ renderer: process.platform === 'win32' ? 'Expo Web / Edge' : 'Expo Web / Chromium', nativeDevice: false, phase, screenshots, checks, errors, external }, null, 2) + '\n');
  console.log(`完了: ${screenshots.length}枚`);
} catch (error) {
  await browser?.contexts()[0]?.pages()[0]?.screenshot({ path: fileURLToPath(new URL('failure.png', out)) });
  throw error;
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    if (process.platform === 'win32') {
      const killer = spawn('taskkill', ['/pid', String(server.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      await new Promise(resolve => killer.once('exit', resolve));
    } else server.kill('SIGTERM');
  }
}
