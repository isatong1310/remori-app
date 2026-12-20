import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile, symlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// 元の製品コードを変更せず、指定された土台を一時ディレクトリで描画する。
const root = fileURLToPath(new URL('../../', import.meta.url));
const work = fileURLToPath(new URL('../.expo/return-baseline/', import.meta.url));
const project = path.join(work, 'mobile');
await mkdir(work, { recursive: true });
const archive = path.join(work, 'base.tar');
const base = '82b526169b0660dd562885d3f15635e6a50b4a96';
execFileSync('git', ['archive', '--format=tar', `--output=${archive}`, base, 'mobile/src', 'mobile/assets', 'mobile/package.json', 'mobile/app.json', 'mobile/tsconfig.json'], { cwd: root, windowsHide: true });
execFileSync('tar', ['-xf', 'base.tar'], { cwd: work, windowsHide: true });
try { await symlink(fileURLToPath(new URL('../node_modules/', import.meta.url)), path.join(project, 'node_modules'), 'junction'); } catch (error) { if (error.code !== 'EEXIST') throw error; }
// 同じ見本データだけを追加。HomeやHeroなどの製品部品は土台のまま。
await writeFile(path.join(project, 'src/features/return-review.tsx'), await readFile(new URL('../src/features/return-review.tsx', import.meta.url)));
const reviewPath = path.join(project, 'src/app/review.tsx');
const review = await readFile(reviewPath, 'utf8');
await writeFile(reviewPath, `import { ReturnReview } from '../features/return-review';\n${review.replace("const [screen, setScreen] = useState(initial);", "const [screen, setScreen] = useState(initial);\n  if (screen.startsWith('return-')) return <ReturnReview mode={screen.replace('return-', '')} />;")}`);
console.log(project);
