// Codex のプルリクエストが更新されるたびに Claude が確かめ、社長に「何が変わったか」をコメントで伝える。
// GitHub Actions（.github/workflows/codex-review.yml）から動く。PR のコードは実行せず、読むだけ。
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";

const { GITHUB_TOKEN, REPO, PR_NUMBER, OWNER_LOGIN = "isatong1310", PR_DIR = "pr" } = process.env;
const MODEL = "claude-opus-5-5";
const MARKER = "<!-- remori-review";
const ALLOWED_FOLDERS = ["hardware/", "video/", "site/"];
const MAX_PATCH_CHARS = 90_000;
const MAX_IMAGES = 4;
const MAX_IMAGE_BYTES = 3_500_000;
const IMAGE_TYPES = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif" };
const SKIP_PATCH = /\.(stl|glb|gltf|obj|3mf|blend|step|stp|ply|mp4|mov|webm|zip|lock)$|package-lock\.json$/i;

async function gh(pathname, init = {}) {
  const response = await fetch(`https://api.github.com${pathname}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...init.headers,
    },
  });
  if (!response.ok) throw new Error(`GitHub ${pathname}: ${response.status} ${await response.text()}`);
  return response.json();
}

// 決まりと仕様は main（Claude の担当）から読む。PR 側で書き換えられたものは使わない
async function readText(file, limit = 20_000) {
  try {
    const text = await readFile(file, "utf8");
    return text.length > limit ? `${text.slice(0, limit)}\n…（以下略）` : text;
  } catch {
    return null;
  }
}

const pr = await gh(`/repos/${REPO}/pulls/${PR_NUMBER}`);
const head = pr.head.sha;
const comments = await gh(`/repos/${REPO}/issues/${PR_NUMBER}/comments?per_page=100`);

// 前回の確認コメント（あれば）から、どこまで見たかを読む
const reviews = comments.filter((c) => c.body?.includes(MARKER));
const lastReview = reviews.at(-1);
const lastSha = lastReview?.body.match(/sha=([0-9a-f]{40})/)?.[1];
if (lastSha === head) {
  console.log("この版は確認済み");
  process.exit(0);
}
const round = reviews.length + 1;

let compare;
try {
  compare = await gh(`/repos/${REPO}/compare/${lastSha ?? pr.base.sha}...${head}`);
} catch {
  // 履歴が書き換わって前回の版が見つからないときは、PR 全体を見る
  compare = await gh(`/repos/${REPO}/compare/${pr.base.sha}...${head}`);
}
const files = compare.files ?? [];
const commits = (compare.commits ?? []).map((c) => `- ${c.commit.message.split("\n")[0]}`);

// 決まりの確認：Codex がさわってよいフォルダは1つだけ
const outside = files.filter((f) => !ALLOWED_FOLDERS.some((dir) => f.filename.startsWith(dir))).map((f) => f.filename);
const folders = [...new Set(files.map((f) => ALLOWED_FOLDERS.find((dir) => f.filename.startsWith(dir))).filter(Boolean))];

// 変更の中身（文字のファイルだけ。古い版の保管庫は後回し）
const ordered = [...files].sort((a, b) => Number(a.filename.includes("/archive/")) - Number(b.filename.includes("/archive/")));
let patchText = "";
for (const f of ordered) {
  const header = `\n--- ${f.filename}（${f.status}、+${f.additions} -${f.deletions}）\n`;
  const body = f.patch && !SKIP_PATCH.test(f.filename) ? f.patch : "（中身は省略：画像・3Dデータなど）";
  if (patchText.length + header.length + body.length > MAX_PATCH_CHARS) {
    patchText += `${header}（長いので省略）`;
    continue;
  }
  patchText += header + body;
}

// 変わった画像（描画結果など）は、Claude にも見せ、コメントにも貼る
const changedImages = ordered.filter((f) => f.status !== "removed" && IMAGE_TYPES[path.extname(f.filename).toLowerCase()] && !f.filename.includes("/archive/"));
const imageBlocks = [];
for (const f of changedImages) {
  if (imageBlocks.length >= MAX_IMAGES) break;
  try {
    const file = path.join(PR_DIR, f.filename);
    if ((await stat(file)).size > MAX_IMAGE_BYTES) continue;
    imageBlocks.push(
      { type: "text", text: `画像：${f.filename}` },
      { type: "image", source: { type: "base64", media_type: IMAGE_TYPES[path.extname(f.filename).toLowerCase()], data: (await readFile(file)).toString("base64") } },
    );
  } catch {
    // 読めない画像は飛ばす
  }
}

// 社長の意図：前回の確認より後に、社長が書いたコメント
const since = lastReview ? new Date(lastReview.created_at) : new Date(0);
const ownerNotes = comments
  .filter((c) => c.user?.login === OWNER_LOGIN && new Date(c.created_at) > since && !c.body.includes(MARKER))
  .map((c) => `- ${c.body.trim()}`);

const docs = ["docs/owner-voice.md", "AGENTS.md", "CLAUDE.md"];
if (folders.includes("hardware/")) docs.push("docs/hardware-spec.md", "docs/hardware-brief.md");
if (folders.includes("site/")) docs.push("docs/sales-plan.md", "docs/brand.md");
if (folders.includes("video/")) docs.push("docs/brand.md");
const docTexts = [];
for (const doc of docs) {
  const text = await readText(doc);
  if (text) docTexts.push(`<doc path="${doc}">\n${text}\n</doc>`);
}

const SYSTEM = `あなたは REMORI（旅の思い出を記録するお守り型の製品とアプリ）の参謀兼CTO の Claude です。
開発部の Codex が出したプルリクエストの更新を確かめ、社長（持ち主。18歳の大学生）に「何が変わったか」を伝えます。
社長はスマホの GitHub 通知でこのコメントを読みます。専門用語を避け、短く、具体的に書きます。迎合せず、気になる点ははっきり書きます。

いちばん大事な決まり：社長の言葉（docs/owner-voice.md と、PR での社長のコメント）は、仕様書（docs）の数字より優先します。
社長が求めた変更（例：口を太く、角を角らしく）を「仕様と違うから戻す」と提案してはいけません。仕様書の数字が社長の言葉と食い違うときは「仕様書を社長の言葉に合わせて更新する（Claude の宿題）」と書きます。
社長の言葉にも仕様書にもない見た目の変更だけを、「社長の承認が要る点」として挙げます。

確かめる観点：
1. 社長の意図（docs/owner-voice.md・PR の本文・社長のコメント・前回の「次に変えようとしていること」）に沿っているか
2. 間違い：数値の矛盾、仕様書（docs）との食い違い、AGENTS.md の決まり（さわってよいのは依頼されたフォルダ1つ、src/ などは変更しない、鍵を書かない）
3. 製品として：見た目の可愛さ・作りやすさ・壊れにくさ。4,980円を払った人に見合う出来か、そのうえで原価（材料・手間）を抑えられているか

出力は Markdown・日本語。見出しは次のとおり、この順で：
### 何が変わったか
3つまでの箇条書き。社長がひと目でわかる言葉で。
### Claude の確認
- ✅ 合っている点（1〜3個）
- ⚠️ 気になる点（なければ「なし」）
### 次に変えようとしていること
社長が OK したら Codex に頼む内容を2〜4項目。なぜそうするかを一言ずつ。直すところがなければ「なし（このまま取り込める）」。
### 社長に決めてほしいこと
判断が必要なときだけ、A／B の選択肢で。なければ「なし。『そのまま作って』で進めます。」
<details><summary>Codex への依頼文（社長が OK したら、ドットがこのまま送ります）</summary>

\`\`\`
（依頼文）
\`\`\`
</details>

依頼文の決まり：冒頭に「社長の意図」を書く。「数字は目安。社長の意図を優先して直してよい（直したら理由を書く）」と入れる。さわってよいフォルダを1つだけ書く。何をしたか・どう確かめたか・残っている課題を PR に書くよう求める。
見出しの前後に挨拶や前置きは書かない。`;

const context = `第${round}回の確認です。

<pr title="${pr.title}" branch="${pr.head.ref}" draft="${pr.draft}">
${(pr.body ?? "").slice(0, 15_000)}
</pr>

<previous_review>
${lastReview ? lastReview.body.slice(0, 8_000) : "（はじめての確認）"}
</previous_review>

<owner_comments_since_last_review>
${ownerNotes.join("\n") || "（なし）"}
</owner_comments_since_last_review>

<commits_since_last_review>
${commits.join("\n") || "（なし）"}
</commits_since_last_review>

<rule_check>
変更したフォルダ：${folders.join("、") || "なし"}
決まりの外のファイル：${outside.length ? outside.join("、") : "なし"}
</rule_check>

<changes>
${patchText || "（変更なし）"}
</changes>

${docTexts.join("\n\n")}`;

const client = new Anthropic();
const stream = client.messages.stream({
  model: MODEL,
  max_tokens: 16000,
  thinking: { type: "adaptive" },
  system: SYSTEM,
  messages: [{ role: "user", content: [...imageBlocks, { type: "text", text: context }] }],
});
const message = await stream.finalMessage();
const review = message.content
  .filter((b) => b.type === "text")
  .map((b) => b.text)
  .join("")
  .trim();
if (message.stop_reason === "refusal" || review === "") throw new Error(`確認文を作れなかった（${message.stop_reason}）`);

const imageLinks = changedImages
  .slice(0, 6)
  .map((f) => `<img src="https://github.com/${REPO}/blob/${head}/${encodeURI(f.filename)}?raw=true" width="260" alt="${f.filename}">`)
  .join(" ");
const warn = outside.length ? `\n> ⚠️ 決まりの外のファイルが変わっています：${outside.slice(0, 10).join("、")}\n` : "";
const roundNote = round > 3 ? "\n> 修正が3回を超えました。続けるか、ここで取り込むかを社長が決めてください。\n" : "";

const body = `${MARKER} sha=${head} round=${round} -->
@${OWNER_LOGIN} Codex の更新を確かめました（**第${round}回**・コミット${commits.length}件・ファイル${files.length}件）
${warn}${roundNote}
${imageLinks ? `${imageLinks}\n` : ""}
${review}

---
**返信のしかた**（ドットに伝えるか、このコメントに返信）
- このままでよい →「そのまま作って」
- 直したいところがある → 意向をそのまま書く（例：「角はもっと太く」）
`;

if (process.env.DRY_RUN) {
  console.log(body);
} else {
  await gh(`/repos/${REPO}/issues/${PR_NUMBER}/comments`, { method: "POST", body: JSON.stringify({ body }) });
}
console.log(`第${round}回の確認をコメントしました（入力 ${message.usage.input_tokens} / 出力 ${message.usage.output_tokens} トークン）`);
