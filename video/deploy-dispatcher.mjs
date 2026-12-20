// AWSの中の書き出し係（dispatcher.mjs）を作る・置き直す・確かめる（2026-10-17 Claude）。
// 実行（video/ で）：
//   node --env-file=../.env.local deploy-dispatcher.mjs            … まとめる → 関数を作る（あれば中身だけ置き直す）→ 1分ごとの呼び出しを付ける
//   node --env-file=../.env.local deploy-dispatcher.mjs --check ID … 思い出IDの動画をAWSの中で書き出して、保存できるかだけ確かめる（注文は使わない）
// 鍵：.env.local の AWS_*（作る人の権限）と SUPABASE_*（関数の環境変数に入れる）。値は表示しない。
import { deflateRawSync } from "node:zlib";
import { build } from "esbuild";
import { IAMClient, CreateRoleCommand, GetRoleCommand, AttachRolePolicyCommand, PutRolePolicyCommand } from "@aws-sdk/client-iam";
import {
  LambdaClient,
  CreateFunctionCommand,
  GetFunctionCommand,
  UpdateFunctionCodeCommand,
  UpdateFunctionConfigurationCommand,
  AddPermissionCommand,
  InvokeCommand,
  waitUntilFunctionUpdatedV2,
  waitUntilFunctionActiveV2,
} from "@aws-sdk/client-lambda";
import { EventBridgeClient, PutRuleCommand, PutTargetsCommand } from "@aws-sdk/client-eventbridge";

const REGION = process.env.AWS_REGION ?? "ap-northeast-1";
const NAME = "remori-render-dispatcher";
const ROLE = "remori-render-dispatcher-role";
const RULE = "remori-render-every-minute";
const MEDIA_BUCKET = process.env.MEDIA_BUCKET;
if (!MEDIA_BUCKET || !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(MEDIA_BUCKET)) throw new Error("MEDIA_BUCKET が .env.local にありません");

const lambda = new LambdaClient({ region: REGION });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (process.argv.includes("--check")) {
  const memoryId = process.argv[process.argv.indexOf("--check") + 1];
  const res = await lambda.send(new InvokeCommand({ FunctionName: NAME, Payload: JSON.stringify({ check: { memoryId } }) }));
  const body = Buffer.from(res.Payload ?? []).toString();
  console.log(res.FunctionError ? `失敗：${body.slice(0, 500)}` : `結果：${body}`);
  process.exit(res.FunctionError ? 1 : 0);
}

// 1. まとめる（依存も含めて1ファイル）
const out = await build({
  entryPoints: ["dispatcher.mjs"],
  bundle: true,
  platform: "node",
  target: "node22",
  // ESMでまとめる（中の部品が import.meta.url を使うため）。CommonJSの部品のために require を用意する
  format: "esm",
  banner: { js: 'import { createRequire as __remoriRequire } from "node:module"; const require = __remoriRequire(import.meta.url);' },
  write: false,
  minify: true,
  legalComments: "none",
});
const code = Buffer.from(out.outputFiles[0].contents);
console.log(`まとめた：${(code.length / 1e6).toFixed(1)}MB`);

// zipに入れる（index.mjs 1つだけ。Lambdaは index.handler で index.mjs を読む）
function zipOne(name, data) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  let crc = 0xffffffff;
  for (const b of data) crc = crcTable[(crc ^ b) & 0xff] ^ (crc >>> 8);
  crc = (crc ^ 0xffffffff) >>> 0;
  const body = deflateRawSync(data);
  const fname = Buffer.from(name);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
  local.writeUInt32LE(crc, 14); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(fname.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10);
  central.writeUInt32LE(crc, 16); central.writeUInt32LE(body.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(fname.length, 28);
  central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
  const centralOffset = local.length + fname.length + body.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + fname.length, 12); end.writeUInt32LE(centralOffset, 16);
  return Buffer.concat([local, fname, body, central, fname, end]);
}
const zip = zipOne("index.mjs", code);

// 2. 関数の役割（書き出しの関数を呼ぶ・S3のできた動画を読む・ログ）
const iam = new IAMClient({ region: "us-east-1" });
let roleArn;
try {
  roleArn = (await iam.send(new GetRoleCommand({ RoleName: ROLE }))).Role.Arn;
} catch {
  const trust = { Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { Service: "lambda.amazonaws.com" }, Action: "sts:AssumeRole" }] };
  roleArn = (await iam.send(new CreateRoleCommand({ RoleName: ROLE, AssumeRolePolicyDocument: JSON.stringify(trust), Description: "REMORI: render_jobs dispatcher" }))).Role.Arn;
  console.log("役割を作った");
  await sleep(10_000); // 役割がAWSの中に行きわたるまで
}
await iam.send(new AttachRolePolicyCommand({ RoleName: ROLE, PolicyArn: "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole" }));
await iam.send(new PutRolePolicyCommand({
  RoleName: ROLE,
  PolicyName: "remori-render-dispatcher",
  PolicyDocument: JSON.stringify({
    Version: "2012-10-17",
    Statement: [
      { Effect: "Allow", Action: ["lambda:InvokeFunction", "lambda:GetFunction"], Resource: "arn:aws:lambda:*:*:function:remotion-render-*" },
      { Effect: "Allow", Action: ["s3:ListBucket", "s3:ListBucketVersions"], Resource: `arn:aws:s3:::${MEDIA_BUCKET}` },
      { Effect: "Allow", Action: ["s3:GetObject", "s3:GetObjectVersion", "s3:PutObject", "s3:DeleteObject", "s3:DeleteObjectVersion"], Resource: `arn:aws:s3:::${MEDIA_BUCKET}/*` },
      { Effect: "Allow", Action: ["s3:ListAllMyBuckets"], Resource: "*" },
      { Effect: "Allow", Action: ["s3:GetBucketLocation", "s3:ListBucket"], Resource: "arn:aws:s3:::remotionlambda-*" },
      { Effect: "Allow", Action: ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"], Resource: "arn:aws:s3:::remotionlambda-*/*" },
    ],
  }),
}));

// 3. 関数を作る／置き直す
const environment = { Variables: { MEDIA_BUCKET, SUPABASE_URL: process.env.SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY } };
if (!environment.Variables.SUPABASE_URL || !environment.Variables.SUPABASE_SERVICE_ROLE_KEY) throw new Error("SUPABASE_* が .env.local にない");
let functionArn;
try {
  functionArn = (await lambda.send(new GetFunctionCommand({ FunctionName: NAME }))).Configuration.FunctionArn;
  await lambda.send(new UpdateFunctionCodeCommand({ FunctionName: NAME, ZipFile: zip }));
  await waitUntilFunctionUpdatedV2({ client: lambda, maxWaitTime: 120 }, { FunctionName: NAME });
  await lambda.send(new UpdateFunctionConfigurationCommand({ FunctionName: NAME, Environment: environment, Timeout: 900, MemorySize: 1024 }));
  await waitUntilFunctionUpdatedV2({ client: lambda, maxWaitTime: 120 }, { FunctionName: NAME });
  console.log("関数を置き直した");
} catch (e) {
  if (e.name !== "ResourceNotFoundException") throw e;
  for (let i = 0; ; i++) {
    try {
      functionArn = (await lambda.send(new CreateFunctionCommand({
        FunctionName: NAME,
        Runtime: "nodejs22.x",
        Handler: "index.handler",
        Role: roleArn,
        Code: { ZipFile: zip },
        Timeout: 900,
        MemorySize: 1024,
        Environment: environment,
        Description: "REMORI: 1分ごとに render_jobs を見て、Remotion Lambdaで書き出す",
      }))).FunctionArn;
      break;
    } catch (err) {
      if (i < 5 && /role|assume/i.test(String(err.message))) { await sleep(5000); continue; } // 役割がまだ行きわたっていない
      throw err;
    }
  }
  await waitUntilFunctionActiveV2({ client: lambda, maxWaitTime: 120 }, { FunctionName: NAME });
  console.log("関数を作った");
}

// 4. 1分ごとに呼ぶ（EventBridge）
const events = new EventBridgeClient({ region: REGION });
const ruleArn = (await events.send(new PutRuleCommand({ Name: RULE, ScheduleExpression: "rate(1 minute)", State: "ENABLED", Description: "REMORI: 動画の注文を見る" }))).RuleArn;
await events.send(new PutTargetsCommand({ Rule: RULE, Targets: [{ Id: "dispatcher", Arn: functionArn }] }));
try {
  await lambda.send(new AddPermissionCommand({ FunctionName: NAME, StatementId: "events-every-minute", Action: "lambda:InvokeFunction", Principal: "events.amazonaws.com", SourceArn: ruleArn }));
} catch (e) {
  if (e.name !== "ResourceConflictException") throw e; // 付いている
}
console.log("1分ごとの呼び出しを付けた");
