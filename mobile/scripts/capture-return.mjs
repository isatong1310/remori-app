import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const before = process.argv.includes('--before');
const verify = process.argv.includes('--verify');
const lifecycle = process.argv.includes('--lifecycle');
const extra = process.argv.includes('--extra');
const project = process.env.RETURN_REVIEW_ROOT || fileURLToPath(new URL('../', import.meta.url));
const base = 'http://localhost:8104';
const out = new URL(`../review/1028_04/${before ? 'before' : 'after'}/`, import.meta.url);
// 有限の検証の子プロセスだけで起動し、失敗時も終了させる。
const server = spawn(process.execPath, [fileURLToPath(new URL('../node_modules/expo/bin/cli', import.meta.url)), 'start', project, '--web', '--port', '8104', '--max-workers', '2'], { cwd: project, windowsHide: true, stdio: 'pipe', env: { ...process.env, EXPO_OFFLINE: '1', EXPO_NO_DOTENV: '1', EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '', CI: '1' } });
server.stdout.on('data', () => {}); server.stderr.on('data', data => process.stderr.write(data));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let browser;
const errors = [], external = [], images = [], clips = [], checks = [], motion = [];
try {
  await mkdir(out, { recursive: true });
  let ready = false;
  for (let i = 0; i < 180; i++) {
    try { if ((await fetch(base, { signal: AbortSignal.timeout(2000) })).ok) { ready = true; break; } } catch {}
    if (server.exitCode !== null) throw Error('Expoが終了しました');
    await sleep(500);
  }
  assert.ok(ready);
  browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, args: ['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'ja-JP', reducedMotion: 'no-preference' });
  page.setDefaultTimeout(30000);
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = route.request().url();
    if (/^https?:/.test(url) && !url.startsWith(`${base}/`)) { external.push(url); return route.abort(); }
    return route.continue();
  });
  async function open(screen, scale = 1) {
    await page.goto(`${base}/review?screen=${screen}&textScale=${scale}`);
    await page.getByTestId('startup-screen').waitFor({ state: 'hidden', timeout: 90000 });
    await page.locator('[role="button"], [role="heading"]').first().waitFor({ timeout: 90000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => [...document.images].every(image => image.complete));
    await sleep(1400);
  }
  async function shot(name) { await page.screenshot({ path: fileURLToPath(new URL(`${name}.png`, out)) }); images.push(name); }
  async function clip(name, seconds = 3, action = async () => {}) {
    const frames = new URL(`../.expo/return-frames/${name}/`, import.meta.url); await mkdir(frames, { recursive: true });
    await action(); const start = Date.now();
    const transforms = [];
    for (let i = 0; i < seconds * 10; i++) {
      await sleep(Math.max(0, start + i * 100 - Date.now()));
      transforms.push(await page.locator('[data-testid$="-motion"]').evaluateAll(els => els.map(el => getComputedStyle(el).transform)));
      await page.screenshot({ path: fileURLToPath(new URL(`${String(i).padStart(3, '0')}.png`, frames)) });
    }
    await new Promise((resolve, reject) => {
      const job = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-framerate', '10', '-i', `${fileURLToPath(frames)}%03d.png`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-y', fileURLToPath(new URL(`${name}.mp4`, out))], { windowsHide: true, stdio: 'pipe' });
      let message = ''; job.stderr.on('data', value => message += value); job.on('error', reject); job.on('exit', code => code === 0 ? resolve() : reject(Error(message)));
    });
    const uniqueTransforms = new Set(transforms.map(value => JSON.stringify(value))).size;
    clips.push(name); motion.push({ name, uniqueTransforms });
    if (name === 'reduced-motion') assert.equal(uniqueTransforms, 1); else assert.ok(uniqueTransforms > 1, `${name}が動く`);
    console.log(`録画: ${name}`);
  }
  const click = name => page.getByRole('button', { name, exact: true }).click();
  const actorMotion = () => page.getByTestId('living-remori-motion').evaluate(el => getComputedStyle(el).transform);
  if (extra) {
    for (const [screen, name] of [['ux-first', 'first-steps'], ['home-locked', 'home-entry'], ['05', 'remori-name'], ['08', 'new-page'], ['wait', 'before-travel'], ['20', 'bind-ready'], ['relink-scan', 'relink-scan'], ['other-book', 'other-owner'], ['missing-book', 'missing']]) {
      await open(screen);
      if (!before) { await page.getByRole('button', { name: 'REMORIにさわる', exact: true }).scrollIntoViewIfNeeded(); await clip(name); }
      await shot(name);
    }
    await open('ux-runtime-normal'); await page.getByRole('tab', { name: 'REMORI', exact: true }).click();
    if (!before) await clip('locked'); await shot('locked');
    await open('ux-intro');
    for (let i = 2; i <= 5; i++) {
      if (before) { await click('つぎへ'); await sleep(900); } else await clip(`intro-${i}`, 3, () => click('つぎへ'));
      await shot(`intro-${i}`);
    }
    await open('name-changes-changes'); await click('ぼくが覚えていることをひらく');
    if (before) { await click('合ってる'); await sleep(1000); } else await clip('change-answer', 3, () => click('合ってる'));
    await shot('change-answer');
    await writeFile(new URL('extra-validation.json', out), JSON.stringify({ fixture: true, images, clips, motion, errors, external }, null, 2) + '\n');
    assert.deepEqual(errors, []); assert.deepEqual(external, []);
  } else if (lifecycle) {
    await open('return-done');
    const frames = await page.evaluate(() => new Promise(resolve => {
      const times = []; let previous = 0;
      function frame(time) { if (previous) times.push(time - previous); previous = time; if (times.length < 180) requestAnimationFrame(frame); else resolve(times); }
      requestAnimationFrame(frame);
    }));
    const sorted = [...frames].sort((a, b) => a - b);
    const frameStats = { samples: frames.length, medianMs: sorted[Math.floor(sorted.length * .5)], p95Ms: sorted[Math.floor(sorted.length * .95)], meanFps: 1000 / (frames.reduce((a, b) => a + b, 0) / frames.length), over34Ms: frames.filter(ms => ms > 34).length };
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
    await sleep(200); const hidden = await actorMotion(); await sleep(400); assert.equal(await actorMotion(), hidden);
    await page.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
    await sleep(200); const visible = await actorMotion(); await sleep(300); assert.notEqual(await actorMotion(), visible);
    checks.push('Webのvisibilitychangeで背景化を模擬し、AppState経由で停止・復帰を確認');
    for (let i = 0; i < 10; i++) {
      await page.getByRole('tab', { name: '本', exact: true }).click(); assert.equal(await page.getByTestId('living-remori-motion').count(), 0);
      await page.getByRole('tab', { name: 'REMORI', exact: true }).click(); assert.equal(await page.getByTestId('living-remori-motion').count(), 1);
    }
    await sleep(300); const switched = await actorMotion(); await sleep(300); assert.notEqual(await actorMotion(), switched);
    checks.push('タブを10往復してもREMORIは1体で、再入場後も動く');
    await writeFile(new URL('lifecycle-validation.json', out), JSON.stringify({ fixture: true, checks, frameStats, limit: 'Windows EdgeのWeb描画。iPhone/Androidの60fps・実際のバックグラウンド遷移は未測定。', errors, external }, null, 2) + '\n');
    assert.deepEqual(errors, []); assert.deepEqual(external, []);
  } else if (verify) {
    for (const mode of ['done', 'done-one', 'pending-one', 'empty', 'design-b', 'design-c']) { await open(`return-${mode}`); await shot(mode === 'done' ? 'design-a' : mode); }
    await open('return-done');
    assert.equal(await page.getByTestId('now-toggle').getAttribute('aria-expanded'), 'false');
    assert.equal(await page.getByText('つまり', { exact: true }).count(), 0);
    assert.ok(await page.getByTestId('now-history').isVisible());
    await page.getByTestId('now-toggle').press('Enter');
    assert.equal(await page.getByTestId('now-toggle').getAttribute('aria-expanded'), 'true');
    await page.getByText('次の旅で、考えてみる問い', { exact: true }).scrollIntoViewIfNeeded(); await shot('done-expanded');
    checks.push('回答・問いの選択が済んだ内容だけ初期状態で畳む。Enterで全文を開く');
    await open('return-pending-one');
    assert.equal(await page.getByTestId('now-toggle').count(), 0);
    await clip('answer', 3, () => click('合ってる'));
    assert.ok(await page.getByText('きみの答え：合ってる', { exact: true }).isVisible());
    assert.equal(await page.getByTestId('now-toggle').count(), 0);
    await click('この問いを持っていく');
    assert.equal(await page.getByTestId('now-toggle').getAttribute('aria-expanded'), 'true');
    await sleep(1400); await shot('answered');
    checks.push('未回答と問い未選択は畳めない。保存後もその場で全文を残す');
    await open('return-pending-fail'); await click('合ってる');
    assert.equal(await page.getByTestId('now-acknowledged').count(), 0);
    assert.ok(await page.getByRole('button', { name: '合ってる', exact: true }).isEnabled());
    checks.push('保存がfalseなら成功のうなずきを出さず、回答を再試行できる');
    await open('return-done');
    await clip('home-idle', 12); await clip('home-touch', 3, () => click('REMORIにさわる'));
    // ホームを覆うシートの裏側は止める。
    await click('ぼくが覚えていることをひらく'); await sleep(400);
    const sheetRest = await actorMotion(); await sleep(300); assert.equal(await actorMotion(), sheetRest);
    checks.push('シートで覆われたホームのREMORIは静止');
    await open('ux-runtime-normal'); await page.getByRole('tab', { name: 'REMORI', exact: true }).click();
    await clip('scan-complete', 4, () => click('「いまのきみ」を見る'));
    await page.getByTestId('home-greeting').waitFor();
    await open('20'); await page.getByRole('button', { name: 'REMORIにさわる', exact: true }).scrollIntoViewIfNeeded();
    await clip('bind-complete', 4, () => click('このページに、結ぶ'));
    await page.getByText('結びました', { exact: true }).waitFor();
    checks.push('スキャン成功とページを結ぶ成功を、実際の画面切り替えから録画（固定API）');
    for (const [screen, name] of [['scan-ios', 'scan'], ['book-confirm', 'scan-success'], ['book-registered', 'registered'], ['hello', 'hello'], ['code', 'code'], ['ux-intro', 'intro'], ['name-changes-name', 'self-name'], ['10', 'register-companions'], ['12', 'register-title'], ['13e', 'collect-media'], ['15', 'conversation'], ['thinking', 'thinking'], ['kizuki-invite', 'metaphor'], ['19', 'video-making'], ['21', 'bound'], ['22', 'third-trip'], ['24', 'completed-book'], ['23', 'meet-again'], ['relink-intro', 'relink'], ['relink-done', 'relinked'], ['account-delete', 'account-delete'], ['account-done', 'account-done']]) {
      await open(screen);
      const actor = page.getByRole('button', { name: 'REMORIにさわる', exact: true }).first();
      if (await actor.count()) await actor.scrollIntoViewIfNeeded();
      await clip(name, name === 'thinking' ? 12 : 3); await shot(name);
    }
    await open('talk-thinking'); await page.getByRole('textbox', { name: 'REMORIに話す', exact: true }).fill('海まで歩いたよ。'); await click('話す');
    await page.getByTestId('thinking-remori-motion').waitFor(); await sleep(200);
    const hero = page.getByTestId('remori-actor-motion');
    const still = await hero.evaluate(el => getComputedStyle(el).transform);
    await clip('conversation-wait', 3);
    assert.equal(await hero.evaluate(el => getComputedStyle(el).transform), still);
    checks.push('会話の返事待ちはThinkingRemoriだけが動き、上のHeroは静止');
    await open('return-empty');
    for (const label of ['景色', '段取りをする', '楽しむ', '名残おしい']) await page.getByRole('radio', { name: label, exact: true }).click();
    await click('これで教える'); await page.getByTestId('before-done').waitFor(); await shot('before-trip-saved');
    checks.push('旅の前の4つの回答を保存すると、元の答えと比較を待つ案内が出る');
    await page.emulateMedia({ reducedMotion: 'reduce' }); await open('return-done');
    const reduced = await actorMotion(); await click('REMORIにさわる'); await sleep(200); assert.equal(await actorMotion(), reduced); await sleep(1300); assert.equal(await actorMotion(), reduced);
    await clip('reduced-motion', 2); await shot('reduced-motion');
    await page.emulateMedia({ reducedMotion: 'no-preference' }); await sleep(300); const resumed = await actorMotion(); await sleep(300); assert.notEqual(await actorMotion(), resumed);
    await page.emulateMedia({ reducedMotion: 'reduce' }); await sleep(100); const stopped = await actorMotion(); await sleep(300); assert.equal(await actorMotion(), stopped);
    checks.push('OSの動きを減らす設定を起動中に変更して停止・再開。タッチでも静止');
    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 667 }); await open('return-done', 2);
      const scaleText = () => page.evaluate(() => {
        const rows = [...document.querySelectorAll('[class*="css-text"]')].filter(el => !el.dataset.returnScaled).map(el => ({ el, font: parseFloat(getComputedStyle(el).fontSize), line: parseFloat(getComputedStyle(el).lineHeight) }));
        for (const { el, font, line } of rows) { el.dataset.returnScaled = 'true'; el.style.fontSize = `${font * 2}px`; if (Number.isFinite(line)) el.style.lineHeight = `${line * 2}px`; }
      });
      await scaleText();
      await page.getByTestId('now-toggle').scrollIntoViewIfNeeded(); await shot(`large-${width}`); await page.getByTestId('now-toggle').click();
      await scaleText(); await page.getByText('次の旅で、考えてみる問い', { exact: true }).scrollIntoViewIfNeeded(); await shot(`large-${width}-expanded`);
      const overflows = await page.locator('[class*="css-text"]').evaluateAll(els => els.filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1); }).map(el => el.textContent));
      assert.deepEqual(overflows, []);
    }
    checks.push('375/320幅・文字2倍で畳む/開くを操作でき、文字の横はみ出しなし');
    await writeFile(new URL('motion-validation.json', out), JSON.stringify({ fixture: true, images, clips, checks, motion, errors, external, recording: '10fpsで画面を採取しMP4化。実機60fpsの証明ではない。', textScale: 'Web上で文字寸法を2倍にした検証。OS実機ではない。' }, null, 2) + '\n');
    assert.deepEqual(errors, []); assert.deepEqual(external, []);
  } else {
  const screens = ['return-pending-one', 'return-done', 'return-empty', 'return-books-six', 'return-map', 'ux-runtime-first', 'scan-ios', 'book-confirm', 'remori-confirm', 'book-registered', 'hello', 'email', 'code', 'ux-intro', 'name-changes-name', '05', '08', '10', '12', 'wait', '13e', '15', 'thinking', 'kizuki-invite', '19', '20', '21', '22', '24', '23', 'relink-intro', 'relink-confirm', 'relink-done', 'account-delete', 'account-done'];
  for (const screen of screens) { await open(screen); await shot(screen); console.log(`撮影: ${screen}`); }
  await open('return-done'); await page.getByTestId('thread').scrollIntoViewIfNeeded(); await shot('thread');
  await open('ux-runtime-normal'); await page.getByRole('tab', { name: 'REMORI', exact: true }).click(); await shot('locked');
  await writeFile(new URL('validation.json', out), JSON.stringify({ fixture: true, images, errors, external }, null, 2) + '\n');
  assert.deepEqual(errors, []); assert.deepEqual(external, []);
  }
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    const killer = spawn('taskkill', ['/pid', String(server.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    await new Promise(resolve => killer.once('exit', resolve));
  }
}
