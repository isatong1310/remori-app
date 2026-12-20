// REMORI本体のIDを作ってDBに登録し、底のフタのNFCに書き込むURLの一覧を出力する（2026-10-14）。
// REMORIにタッチすると、その人の全体（本棚・行った場所・REMORIが覚えていること）が開く。
// ログインして最初に「このREMORIを、自分のものに」を押した人のものになる。本とは結びつけないので、どの本と梱包してもよい。
// 実行: node --env-file=.env.local scripts/create-remoris.mjs 10 試作
//   第1引数: 作る数（省略時 1）
//   第2引数: 管理用ラベルの頭（省略時 "remori"）→ "試作-01" のような label になる
// URLの頭は環境変数 APP_BASE_URL（省略時 http://localhost:3000）。
// CSVはリポジトリの外（環境変数 CODES_DIR、省略時 ../remori-local/codes）に書く。URLをリポジトリに置かないため。
import { randomInt } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

// 読み間違えやすい文字（0/O, 1/l/I）を除いた英数字。12文字で推測は事実上不可能。
const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";
const randomText = (length) => Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

const count = Number(process.argv[2] ?? 1);
const labelPrefix = process.argv[3] ?? "remori";
const baseUrl = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
if (!Number.isInteger(count) || count < 1 || count > 100) {
  console.error("数は1〜100の整数で指定してください");
  process.exit(1);
}

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const remoris = Array.from({ length: count }, (_, i) => ({
  id: randomText(12),
  label: `${labelPrefix}-${String(i + 1).padStart(2, "0")}`,
}));
const { error } = await supabase.from("remoris").insert(remoris);
if (error) {
  console.error(`登録に失敗しました: ${error.message}`);
  process.exit(1);
}

const csv = ["label,url", ...remoris.map((r) => `${r.label},${baseUrl}/r/${r.id}`)].join("\n");
const outDir = process.env.CODES_DIR ?? join("..", "remori-local", "codes");
mkdirSync(outDir, { recursive: true });
const file = join(outDir, `remoris-${labelPrefix}-${Date.now()}.csv`);
writeFileSync(file, csv + "\n");
console.log(csv);
console.log(`\nREMORIを${count}体登録しました → ${file}`);
