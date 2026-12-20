import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile, symlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// 15の製品部品は変更せず、同じ架空データへの入口だけを足す。
const root = fileURLToPath(new URL('../../', import.meta.url));
const work = fileURLToPath(new URL('../.expo/tf15/', import.meta.url));
const project = path.join(work, 'mobile');
await mkdir(work, { recursive: true });
const archive = path.join(work, 'base.tar');
execFileSync('git', ['archive', '--format=tar', `--output=${archive}`, '62bcdfe', 'mobile/src', 'mobile/assets', 'mobile/package.json', 'mobile/app.json', 'mobile/tsconfig.json'], { cwd: root, windowsHide: true });
const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
execFileSync(tar, ['-xf', archive, '-C', work], { windowsHide: true });
try { await symlink(fileURLToPath(new URL('../node_modules/', import.meta.url)), path.join(project, 'node_modules'), 'junction'); } catch (error) { if (error.code !== 'EEXIST') throw error; }
await writeFile(path.join(project, 'src/features/home-remori-review.tsx'), await readFile(new URL('../src/features/home-remori-review.tsx', import.meta.url)));
const reviewPath = path.join(project, 'src/app/review.tsx');
const review = await readFile(reviewPath, 'utf8');
await writeFile(reviewPath, `import { HomeRemoriReview } from '../features/home-remori-review';\n${review.replace("const [screen, setScreen] = useState(initial);", "const [screen, setScreen] = useState(initial);\n  if (screen.startsWith('home-remori-')) return <HomeRemoriReview mode={screen.slice('home-remori-'.length)} />;")}`);
console.log(project);
