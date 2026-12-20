import { chromium } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

// Webの比較であり、iOS/Androidネイティブ・IME・実機の性能を代用しない。
const phase = process.argv.includes('--before') ? 'before' : 'after';
const cwd = process.env.POLISH_REVIEW_CWD || fileURLToPath(new URL('../', import.meta.url));
const port = phase === 'before' ? 8106 : 8107;
const base = `http://localhost:${port}`;
const out = new URL(`../review/1026_06/${phase}/`, import.meta.url);
await mkdir(out, { recursive: true });
const server = spawn(process.execPath, [`${cwd}/node_modules/expo/bin/cli`, 'start', '--web', '--clear', '--port', String(port), '--max-workers', '2'], {
  cwd, stdio: 'pipe', env: { ...process.env, EXPO_OFFLINE: '1', EXPO_NO_DOTENV: '1', EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '', CI: '1' },
});
let log = '', browser, lastPage;
server.stdout.on('data', value => { log = (log + value).slice(-4000); });
server.stderr.on('data', value => { log = (log + value).slice(-4000); });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const stats = values => {
  const sorted = [...values].sort((a, b) => a - b);
  return { n: sorted.length, medianMs: sorted[Math.floor(sorted.length / 2)], p95Ms: sorted[Math.ceil(sorted.length * .95) - 1], maxMs: sorted.at(-1) };
};
const errors = [], results = [];
try {
  let ready = false;
  for (let i = 0; i < 180; i++) {
    try { if ((await fetch(base, { signal: AbortSignal.timeout(2000) })).ok) { ready = true; break; } } catch {}
    if (server.exitCode !== null) throw Error(log);
    await sleep(500);
  }
  assert.ok(ready, 'Expo起動');
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  for (const config of [{ name: 'iphone-width', width: 390, height: 844, cpu: 1 }, { name: 'android-width-slow', width: 360, height: 800, cpu: 4 }]) {
    const context = await browser.newContext({ viewport: { width: config.width, height: config.height }, locale: 'ja-JP', reducedMotion: 'no-preference' });
    // DevToolsフックで、入力中の会話本体の再描画を数える。製品コードに計測を混ぜない。
    await context.addInitScript(() => {
      window.polishMetrics = { renders: {}, inputFrames: [] };
      let previousFibers = new Set();
      window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
        supportsFiber: true, renderers: new Map(), inject(renderer) { this.renderers.set(1, renderer); return 1; }, onCommitFiberUnmount() {},
        onCommitFiberRoot(_id, root) {
          const currentFibers = new Set();
          const walk = fiber => {
            if (!fiber) return;
            currentFibers.add(fiber);
            const name = fiber.type?.name || fiber.type?.render?.name;
            // 更新しなかった枝では古いPerformedWorkが残るため、同じfiberの再利用を除く。
            if (!previousFibers.has(fiber) && (fiber.flags & 1) && name) window.polishMetrics.renders[name] = (window.polishMetrics.renders[name] || 0) + 1;
            walk(fiber.child); walk(fiber.sibling);
          };
          walk(root.current);
          previousFibers = currentFibers;
        },
      };
      document.addEventListener('input', () => { const start = performance.now(); requestAnimationFrame(() => window.polishMetrics.inputFrames.push(performance.now() - start)); }, true);
    });
    const page = await context.newPage();
    lastPage = page;
    page.on('pageerror', e => { errors.push(e.message); console.error('pageerror:', e.stack); });
    await page.route('**/*', route => /^https?:/.test(route.request().url()) && !route.request().url().startsWith(base) ? route.abort() : route.continue());
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: config.cpu });
    const open = async screen => {
      await page.goto(`${base}/review?screen=${screen}&safeTop=${config.cpu === 1 ? 59 : 24}&safeBottom=${config.cpu === 1 ? 34 : 24}`);
      try { await page.getByRole('button').first().waitFor({ timeout: 60000 }); }
      catch (error) { console.error(await page.locator('body').innerText()); await page.screenshot({ path: fileURLToPath(new URL('failed.png', out)) }); throw error; }
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(1000);
    };
    const shot = async name => {
      await page.waitForFunction(() => [...document.images].every(img => img.complete));
      await page.screenshot({ path: fileURLToPath(new URL(`${config.name}-${name}.png`, out)) });
    };
    await open('13-full');
    await page.getByRole('button', { name: '10番目を動かす', exact: true }).waitFor();
    await open('talk-live');
    if (await page.getByRole('button', { name: '文字で書く', exact: true }).count()) await page.getByRole('button', { name: '文字で書く', exact: true }).click();
    const input = page.getByRole('textbox', { name: 'REMORIに話す', exact: true });
    try { await input.waitFor(); } catch (error) { console.error(await page.locator('body').innerText()); throw error; }
    await page.getByTestId('remori-actor').first().scrollIntoViewIfNeeded();
    await shot('empty');
    const emptyShadow = await page.getByTestId('remori-actor-shadow').first().evaluate(el => Number(getComputedStyle(el).opacity));
    const trials = [];
    for (let trial = 0; trial < 3; trial++) {
      await input.fill('');
      await page.waitForTimeout(900);
      await page.evaluate(() => { window.polishMetrics = { renders: {}, inputFrames: [] }; });
      await input.focus();
      for (const char of '海まで歩いた。波の音が聞こえて、急がなくてもいいと思った。友だちと笑いながら、夕日が沈むまで話した。'.repeat(2)) await page.keyboard.insertText(char);
      await page.waitForTimeout(900);
      const measured = await page.evaluate(() => window.polishMetrics);
      const renders = Object.fromEntries(['Conversation', 'Hero', 'RemoriActor', 'TalkCard', 'VoiceComposer', 'ConversationInput'].map(name => [name, measured.renders[name] || 0]));
      if (phase === 'after') { assert.ok(renders.Conversation <= 2, '会話本体は入力の空/非空の境目だけ更新'); assert.equal(renders.Hero, 0, '絵は文字入力で再描画しない'); assert.ok(renders.TalkCard <= 2, '写真カードも入力ごとに再描画しない'); }
      trials.push({ input: stats(measured.inputFrames), renders });
    }
    await shot('written');
    if (phase === 'after') {
      const voice = page.getByRole('button', { name: '声で話す', exact: true });
      const contrast = await voice.evaluate(el => ({ background: getComputedStyle(el).backgroundColor, text: getComputedStyle(el.querySelector('[class*="css-text"]')).color }));
      assert.notEqual(contrast.background, contrast.text, '続けて声で話すの文字が背景に埋もれない');
      assert.equal(contrast.background, 'rgb(255, 255, 255)', '文字があるときは白いボタン');
    }
    await input.fill('海と空の色を、ゆっくり眺めていた。'.repeat(45));
    await page.waitForTimeout(1200);
    // 画面の上へ戻し、重みの最大値と影を見比べる。
    await page.getByTestId('remori-actor').first().scrollIntoViewIfNeeded();
    await shot('weight');
    if (phase === 'after') {
      const heavyShadow = await page.getByTestId('remori-actor-shadow').first().evaluate(el => Number(getComputedStyle(el).opacity));
      assert.ok(heavyShadow > emptyShadow + .05, '言葉を足すと足元の影が濃くなる');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.waitForTimeout(500);
      const still = await page.getByTestId('remori-actor-motion').first().evaluate(el => getComputedStyle(el).transform);
      await input.fill('短い言葉');
      await page.waitForTimeout(800);
      assert.equal(await page.getByTestId('remori-actor-motion').first().evaluate(el => getComputedStyle(el).transform), still, '動きを減らす設定で入力中も静止');
      await shot('reduced');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
    }
    await open('13-full');
    await shot('photos');
    const scrollFrames = await page.evaluate(() => new Promise(resolve => {
      const scroll = [...document.querySelectorAll('div')].find(el => el.scrollHeight > el.clientHeight + 30 && /auto|scroll/.test(getComputedStyle(el).overflowY));
      const gaps = []; let previous, i = 0;
      const frame = now => {
        if (previous !== undefined) gaps.push(now - previous);
        previous = now;
        if (scroll) scroll.scrollTop = (Math.sin(i / 12) + 1) / 2 * (scroll.scrollHeight - scroll.clientHeight);
        if (++i < 121) requestAnimationFrame(frame); else resolve({ gaps, scrollFound: !!scroll });
      };
      requestAnimationFrame(frame);
    }));
    assert.ok(scrollFrames.scrollFound, '10枚の写真一覧を実際にスクロールする');
    const transitions = [];
    for (let i = 0; i < 5; i++) {
      const start = performance.now();
      await page.getByRole('button', { name: '旅の情報を直す', exact: true }).click();
      await page.getByRole('button', { name: '戻る', exact: true }).waitFor();
      transitions.push(performance.now() - start);
      await page.getByRole('button', { name: '戻る', exact: true }).click();
      await page.getByRole('button', { name: '旅の情報を直す', exact: true }).waitFor();
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), config.width, '横はみ出しなし');
    results.push({ ...config, trials, photoScroll: { ...stats(scrollFrames.gaps), scrollFound: scrollFrames.scrollFound, over50ms: scrollFrames.gaps.filter(x => x > 50).length }, transitionsIncludingPlaywrightMs: stats(transitions) });
    console.log(JSON.stringify(results.at(-1)));
    await open('final-talk');
    await page.getByTestId('talk-card').scrollIntoViewIfNeeded();
    if (phase === 'after') {
      const photo = await page.getByTestId('talk-card-photo').boundingBox();
      assert.ok(photo && photo.width > 100 && Math.abs(photo.height / photo.width - .75) < .02, '写真の高さが数値で決まる');
    }
    await shot('photo-question');
    if (phase === 'after') {
      await open('talk-offline');
      if (await page.getByRole('button', { name: '文字で書く', exact: true }).count()) {
        await page.getByRole('button', { name: '文字で書く', exact: true }).click();
        await assert.equal(await input.evaluate(el => document.activeElement === el), true, '文字で書くを押すと入力にフォーカス');
      }
      await input.fill('もう一度、この海に行きたい。');
      assert.equal(await page.getByRole('button', { name: '本棚', exact: true }).isDisabled(), true, '入力中は戻らない');
      await page.getByRole('button', { name: '送る', exact: true }).click();
      await page.getByRole('button', { name: 'もう一度、確かめる', exact: true }).waitFor();
      assert.equal(await input.inputValue(), 'もう一度、この海に行きたい。', '失敗しても入力が残る');
      assert.equal(await page.getByRole('button', { name: '本棚', exact: true }).isEnabled(), true, '回線が切れたままでも画面を離れられる');
      await shot('offline');
      await page.getByRole('button', { name: 'もう一度、確かめる', exact: true }).click();
      await input.waitFor({ state: 'visible' });
      await page.waitForFunction(() => !document.querySelector('textarea')?.disabled);
      assert.equal(await input.inputValue(), 'もう一度、この海に行きたい。', '読み直しても未送信の入力が残る');
      await open('kizuki-conversation');
      const metaphorInput = page.getByRole('textbox', { name: '話す', exact: true });
      await metaphorInput.fill('旅のたびに少しずつ、歩きやすくなると思う。');
      await page.getByRole('button', { name: '話す', exact: true }).click();
      await page.waitForFunction(() => document.querySelector('textarea')?.value === '' && !document.querySelector('textarea')?.disabled);
      await shot('metaphor');
      await page.goto(`${base}/review?screen=final-talk&textScale=2`);
      await page.getByTestId('talk-card').waitFor();
      await page.waitForFunction(() => document.querySelector('[aria-label="文字で書く"]') || document.querySelector('textarea[aria-label="REMORIに話す"]'));
      if (await page.getByRole('button', { name: '文字で書く', exact: true }).count()) await page.getByRole('button', { name: '文字で書く', exact: true }).click();
      await input.fill('海を見た。');
      await page.evaluate(() => {
        const text = [...document.querySelectorAll('[class*="css-text"],input,textarea')].map(el => ({ el, size: parseFloat(getComputedStyle(el).fontSize), line: parseFloat(getComputedStyle(el).lineHeight) }));
        text.forEach(({ el, size, line }) => { el.style.fontSize = `${size * 2}px`; if (Number.isFinite(line)) el.style.lineHeight = `${line * 2}px`; });
      });
      await page.getByRole('button', { name: '送る', exact: true }).scrollIntoViewIfNeeded();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), config.width, '文字2倍でも横にはみ出さない');
      const sendBox = await page.getByRole('button', { name: '送る', exact: true }).boundingBox();
      assert.ok(sendBox && sendBox.x >= 0 && sendBox.x + sendBox.width <= config.width && sendBox.y >= 0 && sendBox.y + sendBox.height <= config.height, '送信ボタン全体が画面に入る');
      assert.equal(await page.evaluate(() => [...document.querySelectorAll('div')].some(el => el.scrollLeft > 1)), false, '横にずれて文字が隠れない');
      await shot('large-text');
    }
    if (phase === 'after' && config.cpu === 1) {
      // 計測を終えてから短い動画を撮る。撮影負荷を速度比較には含めない。
      await open('talk-live');
      if (await page.getByRole('button', { name: '文字で書く', exact: true }).count()) await page.getByRole('button', { name: '文字で書く', exact: true }).click();
      await page.getByTestId('remori-actor').first().scrollIntoViewIfNeeded();
      await page.waitForTimeout(1000);
      const frames = new URL('../.expo/polish-frames/', import.meta.url);
      await mkdir(frames, { recursive: true });
      const start = Date.now();
      for (let frame = 0; frame < 50; frame++) {
        if (frame === 10) await input.fill('海まで、のんびり歩いた。'.repeat(65));
        if (frame === 32) await page.getByTestId('remori-actor').first().click();
        await sleep(Math.max(0, start + frame * 100 - Date.now()));
        await page.screenshot({ path: fileURLToPath(new URL(`weight-${String(frame).padStart(3, '0')}.png`, frames)) });
      }
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '10', '-i', fileURLToPath(frames) + 'weight-%03d.png', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', fileURLToPath(new URL('input-weight.mp4', out))]);
    }
    await context.close();
  }
  assert.deepEqual(errors, []);
  await writeFile(new URL('performance.json', out), JSON.stringify({ phase, browser: browser.version(), environment: 'Linux / Expo Web development / Chromium。画面幅とCPU低速化のみ。実機・OSキーボード・IME・ネイティブ描画の計測ではない。入力はinputイベントから次のrequestAnimationFrameまで。遷移はPlaywright待機込み。', results, errors }, null, 2) + '\n');
} catch (error) {
  console.error(log);
  if (lastPage && !lastPage.isClosed()) { console.error(await lastPage.locator('body').innerText()); await lastPage.screenshot({ path: fileURLToPath(new URL('failed.png', out)) }); }
  throw error;
}
finally { await browser?.close(); server.kill(); }
