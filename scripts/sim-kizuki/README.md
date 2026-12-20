# 1030_07の試し

架空の3人が各3旅を振り返る。本番のプロンプト・道具・検査をVMで読み込み、DB・認証・ロックをメモリ内の代替に差し替える。`clients.ts`の評価を禁止し、Supabaseクライアントを作らない。写真は架空の説明文で、動画は書き出さない。

実施済みの3回はやり直さない。`run.mjs`は完了済みの回と4回目を拒否する。第1回は土台のコード、第2・3回はその時点の修正で実施した。各回の正確な実行条件と欠損は結果のauditに記載する。最終コードで第1回を再実行しても土台の再現にはならない。

**全3回に試験DBの不備がある。** 会話のIDをUUIDにしていたため、ID順に読み出すカード作成で発言順が崩れた。振り返りのAPIには別の配列を正しい順で送っていた。最終コードでは本番のidentity同様に連番と数値順に修正し、14発言の検査を追加した。既存27旅の記録順が復元できることを無料で照合したが、カード以降をAIで作り直していない。品質改善の実証として扱わない。

## 実行条件

Node 24、リポジトリの依存が必要。本人役はSonnet 5.5、振り返り・たとえ話はOpus 5.5、記録カードはHaiku 5.5、いまのきみと第三者評価はSonnet 5.5。本人役の性格・旅は`travelers.mjs`にある。

鍵を必要とする処理は`runtime.mjs`の`readAnthropicKey`だけ。指定ファイルの`ANTHROPIC_API_KEY`行だけを抽出し、dotenv・環境ファイル全体の読込み・他の鍵の抽出はしない。鍵やHTTP認証ヘッダーを記録しない。

```powershell
# 以下の有料処理は実施済み。追加実行しない。
node --experimental-vm-modules scripts/sim-kizuki/run.mjs 3
node --experimental-vm-modules scripts/sim-kizuki/review.mjs 3

# 無料の照合・集計（鍵を読まない）
node --experimental-vm-modules --test --test-isolation=none scripts/sim-kizuki/safety.test.mjs src/lib/server/kizuki/*.test.mjs
node scripts/sim-kizuki/summarize.mjs
node --experimental-vm-modules scripts/sim-kizuki/audit-order.mjs
```

`--resume`は失敗した回の未完了の段階専用。通信後に記録が欠けた場合は、課金済みの処理を再送せず、人が記録を照合してから再開する。`recover-initial.mjs`と`record-refusal.mjs`は当日の一度限りの復旧用で、再実行しない。

## 費用と記録

`src/lib/server/usage.ts`と同じモデル単価・キャッシュ倍率を使う。各呼び出し前に入力のUTF-8バイト数と最大出力から保守的に費用を確保し、総額24.80ドルを超えそうなら停止する。実レスポンスのusageで確定し、通信状態が不明なものは確保額を残す。台帳は`docs/inner-design/sim-1030/usage.json`。第三者評価も含む。

`round-N-calls/`は架空の入力・生応答、`round-N-full.json`は会話・カード・反応・ホーム・手元の表、`round-N-conversation.md`は読みやすい全文。生応答は本番の表示フィルター前で、画面に表示された内容とは区別する。第1回は初期の生応答と一部結果に欠損がある。`round-N.md`のAI評価だけを結論にせず、`round-N-audit.md`と照合する。

## 画面確認

`EXPO_NO_DOTENV=1`・`EXPO_OFFLINE=1`・`CI=1`でローカルExpo Webを8130番で起動し、`mobile`で`node scripts/capture-kizuki-deep.mjs`、同じコマンドに`--journey`、`--actual`を付けて撮影する。ブラウザーの外部通信を遮断し、架空のAPIを使用する。画像と操作結果は`mobile/review/1030_07/`。Webの幅・高さの確認であり、iOS/Android実機・OSの文字拡大・読み上げの検証ではない。
