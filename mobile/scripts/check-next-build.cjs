// 鍵は引数の.env.localから子プロセスの環境へだけ渡す。ファイルの内容は出力しない。
const { spawnSync } = require('node:child_process');
if (!process.argv[2]) throw new Error('検証用の環境ファイルを指定してください');
process.loadEnvFile(process.argv[2]);
const result = spawnSync(process.execPath, ['node_modules/next/dist/bin/next', 'build'], { env: process.env, stdio: 'inherit' });
process.exit(result.status ?? 1);
