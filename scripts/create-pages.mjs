// 買い足しページのIDを作ってDBに登録し、NFCに書き込むURLの一覧を出力する。
// 買い足しページは、どの本にも属さずに出荷される。持ち主がログインした状態でタッチすると、空きのある本に加わる。
// 実行: node --env-file=.env.local scripts/create-pages.mjs 3 追加
//   第1引数: 作る枚数（省略時 3＝3枚セット）
//   第2引数: 管理用ラベルの頭（省略時 "page"）。DBには残らず、CSVの1列目にだけ出る
// URLの頭は環境変数 APP_BASE_URL（省略時 http://localhost:3000）。
// CSVはリポジトリの外（環境変数 CODES_DIR、省略時 ../remori-local/codes）に書く。コードをリポジトリに置かないため。
import { randomInt } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

// 読み間違えやすい文字（0/O, 1/l/I）を除いた英数字。12文字で推測は事実上不可能。
const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";
const randomText = (length) => Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

const count = Number(process.argv[2] ?? 3);
const labelPrefix = process.argv[3] ?? "page";
const baseUrl = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
if (!Number.isInteger(count) || count < 1 || count > 300) {
  console.error("枚数は1〜300の整数で指定してください");
  process.exit(1);
}

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const pages = Array.from({ length: count }, () => ({ id: randomText(12) }));
const { error } = await supabase.from("pages").insert(pages);
if (error) {
  console.error(`登録に失敗しました: ${error.message}`);
  process.exit(1);
}

const csv = ["label,url", ...pages.map((p, i) => `${labelPrefix}-${String(i + 1).padStart(3, "0")},${baseUrl}/p/${p.id}`)].join("\n");
const outDir = process.env.CODES_DIR ?? join("..", "remori-local", "codes");
mkdirSync(outDir, { recursive: true });
const file = join(outDir, `pages-${labelPrefix}-${Date.now()}.csv`);
writeFileSync(file, csv + "\n");
console.log(csv);
console.log(`\n買い足しページを${count}枚登録しました → ${file}`);
