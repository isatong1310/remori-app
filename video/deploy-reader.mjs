// 写真と動画を読み取る係（reading-worker.mjs）をAWS Lambdaへ作る・置き直す（2026-11-05 Claude）。
// 実行（video/ で）：node --env-file=../.env.local deploy-reader.mjs
// 使う鍵：.env.local の AWS_*・ANTHROPIC_API_KEY・MEDIA_BUCKET・REMORI_READING_TOKEN。値は表示しない。
// このファイルは鍵を書き込まない。表示されたURLと合言葉は、社長がGitHubのSecretsへ入れる。
// Transcribeは使わない（社長 11/2）。
import { execFileSync } from "node:child_process";
import { deflateRawSync } from "node:zlib";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";
import { IAMClient, AttachRolePolicyCommand, CreateRoleCommand, GetRoleCommand } from "@aws-sdk/client-iam";
import {
  LambdaClient, AddPermissionCommand, CreateFunctionCommand, CreateFunctionUrlConfigCommand, GetFunctionCommand,
  GetFunctionUrlConfigCommand, UpdateFunctionCodeCommand, UpdateFunctionConfigurationCommand,
  waitUntilFunctionActiveV2, waitUntilFunctionUpdatedV2,
} from "@aws-sdk/client-lambda";

const REGION = process.env.AWS_REGION ?? "ap-northeast-1";
const NAME = "remori-reading-worker", ROLE = "remori-reading-role";
const BUCKET = process.env.MEDIA_BUCKET, TOKEN = process.env.REMORI_READING_TOKEN, KEY = process.env.ANTHROPIC_API_KEY;
if (!BUCKET || !KEY) throw new Error("MEDIA_BUCKET と ANTHROPIC_API_KEY が .env.local に要る");
if (!TOKEN || TOKEN.length < 32) throw new Error("REMORI_READING_TOKEN（32文字以上）が .env.local に要る");
const lambda = new LambdaClient({ region: REGION });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// 1. 係のコードをまとめる。AWSのSDKは実行環境にある。
const out = await build({ entryPoints: ["reading-worker.mjs"], bundle: true, platform: "node", target: "node22", format: "esm", external: ["@aws-sdk/*"], write: false, minify: true, legalComments: "none" });
const code = Buffer.from(out.outputFiles[0].contents);

// 2. ffmpegは、Remotionと同じ版のARM向け部品をnpmから取る。
const version = JSON.parse(readFileSync("package.json", "utf8")).dependencies.remotion;
const work = mkdtempSync(join(tmpdir(), "remori-reader-"));
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
execFileSync(npm, ["pack", `@remotion/compositor-linux-arm64-gnu@${version}`, "--silent"], { cwd: work, shell: process.platform === "win32" });
const tarball = readdirSync(work).find(name => name.endsWith(".tgz"));
execFileSync("tar", ["-xf", tarball], { cwd: work });
const binaries = join(work, "package");

// 3. zipにする。実行ファイルの権限を保つ。
function zip(files) {
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const parts = [], central = [];
  let offset = 0;
  for (const { name, data, mode } of files) {
    let crc = 0xffffffff;
    for (const byte of data) crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    crc = (crc ^ 0xffffffff) >>> 0;
    const body = deflateRawSync(data, { level: 9 }), fileName = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8); local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(fileName.length, 26);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0); head.writeUInt16LE(0x031e, 4); head.writeUInt16LE(20, 6); head.writeUInt16LE(8, 10); head.writeUInt32LE(crc, 16);
    head.writeUInt32LE(body.length, 20); head.writeUInt32LE(data.length, 24); head.writeUInt16LE(fileName.length, 28);
    head.writeUInt32LE(((0o100000 | mode) << 16) >>> 0, 38); head.writeUInt32LE(offset, 42);
    parts.push(local, fileName, body); central.push(head, fileName);
    offset += local.length + fileName.length + body.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}
const files = [{ name: "index.mjs", data: code, mode: 0o644 }];
for (const name of readdirSync(binaries)) {
  const path = join(binaries, name);
  if (!statSync(path).isFile() || !(name === "ffmpeg" || name === "ffprobe" || name.includes(".so"))) continue;
  files.push({ name: `bin/${name}`, data: readFileSync(path), mode: 0o755 });
}
if (!files.some(file => file.name === "bin/ffmpeg") || !files.some(file => file.name === "bin/ffprobe")) throw new Error("ffmpeg/ffprobe が部品に見つからない");
const archive = zip(files);
rmSync(work, { recursive: true, force: true });
console.log(`まとめた：${(archive.length / 1e6).toFixed(1)}MB`);

// 4. 役割（ログだけ）。素材は署名URLで読むのでS3の権限は持たせない。
const iam = new IAMClient({ region: REGION });
let roleArn;
try { roleArn = (await iam.send(new GetRoleCommand({ RoleName: ROLE }))).Role.Arn; }
catch {
  roleArn = (await iam.send(new CreateRoleCommand({ RoleName: ROLE, AssumeRolePolicyDocument: JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { Service: "lambda.amazonaws.com" }, Action: "sts:AssumeRole" }] }) }))).Role.Arn;
  await iam.send(new AttachRolePolicyCommand({ RoleName: ROLE, PolicyArn: "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole" }));
  await sleep(10000);
}

// 5. 関数を作る／置き直す。
const settings = {
  Runtime: "nodejs24.x", Handler: "index.handler", Role: roleArn, MemorySize: 2048, Timeout: 100, EphemeralStorage: { Size: 1024 },
  Environment: { Variables: {
    ANTHROPIC_API_KEY: KEY, REMORI_READING_TOKEN: TOKEN,
    REMORI_READING_MEDIA_HOSTS: [`${BUCKET}.s3.${REGION}.amazonaws.com`, `${BUCKET}.s3.amazonaws.com`].join(","),
    PATH: "/var/task/bin:/var/lang/bin:/usr/local/bin:/usr/bin:/bin", LD_LIBRARY_PATH: "/var/task/bin:/var/lang/lib:/lib64:/usr/lib64",
  } },
};
let exists = true;
try { await lambda.send(new GetFunctionCommand({ FunctionName: NAME })); } catch { exists = false; }
if (exists) {
  await lambda.send(new UpdateFunctionCodeCommand({ FunctionName: NAME, ZipFile: archive, Architectures: ["arm64"] }));
  await waitUntilFunctionUpdatedV2({ client: lambda, maxWaitTime: 120 }, { FunctionName: NAME });
  await lambda.send(new UpdateFunctionConfigurationCommand({ FunctionName: NAME, ...settings }));
  await waitUntilFunctionUpdatedV2({ client: lambda, maxWaitTime: 120 }, { FunctionName: NAME });
} else {
  await lambda.send(new CreateFunctionCommand({ FunctionName: NAME, Code: { ZipFile: archive }, Architectures: ["arm64"], ...settings }));
  await waitUntilFunctionActiveV2({ client: lambda, maxWaitTime: 120 }, { FunctionName: NAME });
}

// 6. HTTPSの入口。中でREMORI_READING_TOKENを確かめる。
let url;
try { url = (await lambda.send(new GetFunctionUrlConfigCommand({ FunctionName: NAME }))).FunctionUrl; }
catch {
  url = (await lambda.send(new CreateFunctionUrlConfigCommand({ FunctionName: NAME, AuthType: "NONE" }))).FunctionUrl;
  await lambda.send(new AddPermissionCommand({ FunctionName: NAME, StatementId: "public-url", Action: "lambda:InvokeFunctionUrl", Principal: "*", FunctionUrlAuthType: "NONE" }));
  await lambda.send(new AddPermissionCommand({ FunctionName: NAME, StatementId: "public-url-invoke", Action: "lambda:InvokeFunction", Principal: "*", InvokedViaFunctionUrl: true })).catch(() => {});
}
console.log(`READING_URL=${url}`);
