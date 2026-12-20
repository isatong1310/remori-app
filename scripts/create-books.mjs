// 本（セット）とページのIDを作ってDBに登録し、NFCに書き込むURLの一覧を出力する（--code のときは底のシールのコードも）。
// 実行: node --env-file=.env.local scripts/create-books.mjs 3 試作
//   第1引数: 作る冊数（省略時 1）
//   第2引数: 管理用ラベルの頭（省略時 "book"）→ "試作-01" のような label になる
//   第3引数: ページ数（省略時 3＝箱に入れる枚数。1冊の最大は6）
//   ふつうはコードなし：ログインして最初に「この本を、自分のものに」を押した人の本になる（2026-10-14 社長「コードを無しにする方向で」）。
//   --code: 底のシールのコードを作る。NFCの書き込みを外注する・店頭に見本を置くなど、本に触れずにURLを知る人がいるときに使う
// URLの頭は環境変数 APP_BASE_URL（省略時 http://localhost:3000）。
// CSVはリポジトリの外（環境変数 CODES_DIR、省略時 ../remori-local/codes）に書く。URLとコードをリポジトリに置かないため。
// 以下は --code のとき：シールのコードはDBにはハッシュしか残らない。出力したCSVをなくすと二度と表示できないので、先にシールを印刷する。
// コードはどの本にも使える1回きりの合言葉（link_codes）。REMORIと本は、どの組み合わせで梱包してもよい（2026-10-13）。
// 底のシールは9×12mm（ブラザー PT-P910BT・9mmテープ、長さ12mm・余白小）。コードは8文字を4文字ずつ2行で印字する（2026-10-11）。
// シール用のCSV（stickers-…csv）は1冊1行で、P-touch Editorの差し込み印刷にそのまま使える。
// コードなしのときも、底のシール（REMORIのロゴ）で光造形の排液穴をふさぐ（docs/3d-goal.md）。
import { createHash, randomInt } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

// 読み間違えやすい文字（0/O, 1/l/I）を除いた英数字。12文字で推測は事実上不可能。
const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";
const randomText = (length, alphabet = ALPHABET) =>
  Array.from({ length }, () => alphabet[randomInt(alphabet.length)]).join("");
// シールのコードは大文字で、小さく印字しても見間違えにくい22文字だけを使う（0/O/Q、1/I/L、2/Z、5/S、8/B、G、V は使わない）。
// 8文字で約550億通り。つなげるには本のページ（NFC）を実際にタッチする必要があり、つないだ後のコードは使えない。
const CODE_ALPHABET = "ACDEFHJKMNPRTUWXY34679";
const sha256 = (value) => createHash("sha256").update(value).digest("hex");

// 前の書き方（--no-code）は、そのまま「コードなし」として受け付ける
const noCode = !process.argv.includes("--code");
const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const count = Number(args[0] ?? 1);
const labelPrefix = args[1] ?? "book";
const pagesPerBook = Number(args[2] ?? 3);
const baseUrl = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");

const MAX_PAGES = 6; // 1冊の最大ページ数（CLAUDE.md）
if (!Number.isInteger(count) || count < 1 || count > 100) {
  console.error("冊数は1〜100の整数で指定してください");
  process.exit(1);
}
if (!Number.isInteger(pagesPerBook) || pagesPerBook < 1 || pagesPerBook > MAX_PAGES) {
  console.error(`ページ数は1〜${MAX_PAGES}の整数で指定してください`);
  process.exit(1);
}

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const books = Array.from({ length: count }, (_, i) => {
  const code = randomText(8, CODE_ALPHABET);
  return {
    id: randomText(12),
    label: `${labelPrefix}-${String(i + 1).padStart(2, "0")}`,
    code: noCode ? "(コードなし)" : `${code.slice(0, 4)}-${code.slice(4)}`,
    lines: noCode ? null : [code.slice(0, 4), code.slice(4)],
    // 入力は normalizeLinkCode（src/lib/server/owners.ts）で小文字にそろえてから照らすので、ハッシュも小文字で作る
    codeHash: noCode ? null : sha256(code.toLowerCase()),
  };
});
const pages = books.flatMap((book) =>
  Array.from({ length: pagesPerBook }, (_, i) => ({ id: randomText(12), book_id: book.id, position: i + 1 })),
);

const { error: bookError } = await supabase
  .from("books")
  .insert(books.map(({ id, label }) => ({ id, label, needs_code: !noCode })));
if (bookError) {
  console.error(`本の登録に失敗しました: ${bookError.message}`);
  process.exit(1);
}
if (!noCode) {
  const { error: codeError } = await supabase
    .from("link_codes")
    .insert(books.map(({ label, codeHash }) => ({ code_hash: codeHash, label })));
  if (codeError) {
    console.error(`シールのコードの登録に失敗しました: ${codeError.message}`);
    process.exit(1);
  }
}
const { error: pageError } = await supabase.from("pages").insert(pages);
if (pageError) {
  console.error(`ページの登録に失敗しました: ${pageError.message}`);
  process.exit(1);
}

const rows = ["book,sticker_code,page,url"];
for (const book of books) {
  for (const page of pages.filter((p) => p.book_id === book.id)) {
    rows.push(`${book.label},${book.code},${page.position},${baseUrl}/p/${page.id}`);
  }
}
const outDir = process.env.CODES_DIR ?? join("..", "remori-local", "codes");
mkdirSync(outDir, { recursive: true });
const csv = rows.join("\n");
const file = join(outDir, `books-${labelPrefix}-${Date.now()}.csv`);
writeFileSync(file, csv + "\n");
console.log(csv);
console.log(`\n${count}冊（各${pagesPerBook}ページ）を登録しました → ${file}`);
if (!noCode) {
  const stickers = ["book,line1,line2", ...books.map((b) => `${b.label},${b.lines[0]},${b.lines[1]}`)].join("\n");
  const stickerFile = join(outDir, `stickers-${labelPrefix}-${Date.now()}.csv`);
  writeFileSync(stickerFile, stickers + "\n");
  console.log(`底のシール（9×12mm・2行）の差し込み印刷用 → ${stickerFile}`);
}
