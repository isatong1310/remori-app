<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# 開発部（Codex）への決まりごと

このリポジトリは会社形式で分担している。社長＝持ち主の人間、参謀兼CTO＝Claude、デザイン部＝ChatGPT、開発部＝Codex、スケジュールと事業の管理＝dot。
Codexの役割は、ローンチできる品質まで仕上げること。アプリ本体は「Claudeが第一段階を作る → Codexが第三者の目で見直して指摘し、直して仕上げる → Claudeが確かめて取り込む」の流れ（2026-10-08 社長決定）。
Codexの成果はプルリクエストで出し、Claudeが「社長の方針に沿っているか」「間違いがないか」を確かめてから取り込む。

- 社長からの依頼文と画像は、mainの `docs/requests/`（`<番号>.md` と `<番号>.png`）に置く。社長が「docs/requests/<番号> をやって」のように短く言ったら、作業ブランチのままで `git fetch origin main` のあと `git show origin/main:docs/requests/<番号>.md` で読み、画像も同じように取り出して見る。依頼の中身はそのファイルに従う
- 1回の依頼でさわってよいのは、依頼に書かれた範囲だけ：`video/`（思い出動画）、`hardware/`（3D印刷データ）、`site/`（予約ページ）、`src/`（ウェブ版の仕上げ。依頼に書かれたファイル・画面だけ）、`mobile/`（iPhoneアプリ。`docs/app.md` に合わせる）
- アプリ本体の仕上げの依頼では、直す前に、第三者の目で見直した結果（不具合・分かりにくいところ・安全面の心配）をPRの説明に書く。仕様（`CLAUDE.md`・`docs/owner-voice.md`）、画面の文言と世界観、データベースの形は変えない。変えた方がいいと思ったら、変えずに提案として書く
- `supabase/`、`scripts/`、`docs/`、`design/`、`.github/`、`CLAUDE.md`、このファイルは変更しない（データベース・確認の仕組み・資料はClaudeの担当）
- 製品の方針は `CLAUDE.md`、計画は `docs/plan.md`、見た目の仕様は `design/from-chatgpt/specs/` を読む
- 絵の基準と、ChatGPTへの頼み方は、ドライブ「REMORI デザイン共有」の `00_はじめに（基準の絵と頼み方）/はじめに読む.md` が正。基準はアプリに実際に入っている絵（`mobile/assets/remori/`）で、胸は「あわじ結びだけ」。古い依頼書に出てくる `アプリのREMORI（最初のローポリ・基準）`（いまは「…・古い胸・使わない」）・`REMORI 7種（新しい胸）`（いまは「光のある胸・基準にしない」）・`REMORI_基準画像_ポーズC_赤` は添付に使わない（2026-10-26 社長「基準となる、持ち出されている画像が違う」「あたらしい淡路結びのみ」）
- ChatGPTの絵・画面の見本は「素材」として使う。画面の組み立て（配置・動き・流れ）は社長の言葉から自分で考え、見本をそのまま写さない（2026-10-29 社長「あくまで素材として使ってあげてほしい」）。新しい絵が要るときは `06_依頼/<番号>_<内容>/` に添付する絵と「ChatGPTに送る文.md」を置く（dotがChatGPTに送る）
- 3D（`hardware/`）の依頼では、作業の前に `docs/3d-goal.md`（目標・社長の基準・これまでの失敗・完成条件C1〜C18・確かめ方）を必ず読む。最後に完成条件を全部測り、全部合格してから報告する
- 鍵・パスワードはコードに書かない。環境変数から読む
- コメントとプルリクエストの説明は日本語で書く。何をしたか・どう確かめたか・残っている課題を書く
- ブランチ名は `codex/` で始める。PRの説明の冒頭には、依頼に書かれた「社長の意図」を写す。PRはClaudeが確かめてから取り込む
- 見た目が変わる作業では、描画した画像（png）をコミットに含める。Claudeと社長の確認に使う
- 画面・質問・ボタン・図を足す・変えるときは `docs/meaning-map.md`（意味の表）を読み、その部品が「なぜ、ここで・いま」あり「結果が次にどこで使われるか」をPRの説明に書く。表に合わない・理由が書けないものは作らず、提案として書く（2026-10-31 社長「一つ一つの行動に意味を持たせないと、意味がわからないアプリ制作になる」）
