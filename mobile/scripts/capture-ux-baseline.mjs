import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// 既存の変更前30枚に、選択中の本とスクロール位置の再現を追加する。
// 比較元は依頼開始時のmain。作業中のファイルは必ず元に戻し、他の検証と同時実行しない。
const base = '5ac2f3f851e302aa55f8da65802b4c403555ba8a';
const paths = ['src/features/books-tab.tsx', 'src/features/intro.tsx', 'src/features/main-tabs.tsx', 'src/features/sign-in.tsx', 'src/components/journey-ui.tsx', 'src/components/ui.tsx'];
const backups = [];
try {
  for (const path of paths) {
    const url = new URL(`../${path}`, import.meta.url);
    backups.push({ url, content: await readFile(url) });
    const content = execFileSync('git', ['show', `${base}:mobile/${path}`], { windowsHide: true });
    await writeFile(url, content);
  }
  execFileSync(process.execPath, [fileURLToPath(new URL('capture-ux.mjs', import.meta.url)), '--before', '--focus'], { windowsHide: true, stdio: 'inherit' });
} finally {
  for (const { url, content } of backups) await writeFile(url, content);
}
