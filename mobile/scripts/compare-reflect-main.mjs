import sharp from 'sharp';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// 社長の元画像と実コンポーネントの描画を、同じ幅で並べる。画像の中身は加工しない。
const root = fileURLToPath(new URL('../../', import.meta.url));
const out = fileURLToPath(new URL('../review/1031_01/', import.meta.url));
const labels = ['社長の画像 / TestFlight 18', '変更後 / iPhoneサイズ（Web）', '変更後 / Androidサイズ（Web）'];
for (const [kind, after] of [['thread', 'thread-2'], ['shelf', 'shelf-6'], ['talk', 'talk-once-2']]) {
  const before = execFileSync('git', ['show', `origin/main:docs/requests/1031_01_${kind}.png`], { cwd: root, maxBuffer: 20 * 1024 * 1024 });
  const inputs = [before, `${out}/iphone-${after}.png`, `${out}/android-${after}.png`];
  const layers = [];
  for (let index = 0; index < inputs.length; index++) {
    const input = await sharp(inputs[index]).resize({ width: 390 }).png().toBuffer();
    const caption = Buffer.from(`<svg width="390" height="64"><rect width="390" height="64" fill="white"/><text x="12" y="26" font-family="Meiryo, sans-serif" font-size="17" fill="#302c29">${labels[index]}</text><text x="12" y="50" font-family="Meiryo, sans-serif" font-size="12" fill="#655d54">${index ? '架空の旅 / 安全領域を再現 / 実機撮影ではありません' : '依頼画像を縦横比を保って縮小'}</text></svg>`);
    layers.push({ input: caption, left: 16 + 406 * index, top: 0 }, { input, left: 16 + 406 * index, top: 64 });
  }
  await sharp({ create: { width: 1234, height: 990, channels: 3, background: '#efede9' } }).composite(layers).png().toFile(`${out}/compare-${kind}.png`);
}
console.log('依頼画像との比較3枚を作成');
