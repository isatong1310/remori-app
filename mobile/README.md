# REMORI アプリ（iPhone・Android）・第1段＋第3段の前半

`docs/requests/1014_08.md`・`docs/requests/1017_01.md`に対応。Expo **SDK 57**（作業時の安定版57.0.28）、React Native 0.86、TypeScript、Expo Routerで作ったネイティブ画面です。アプリ名はREMORI、bundle IDは`jp.remori.app`です。

## 入っているもの

- Webと同じ挨拶・メール→6桁OTP。Supabase Authの同じアカウントを使います。
- iPhoneのSecureStoreにセッションを置きます。長い値は分割し、書き込み途中の失敗で前のセッションを壊さない構造です。前面でトークンを更新し、APIの401でログインへ戻ります。タッチした先は再ログイン後も引き継ぎます。
- `react-native-nfc-manager` 4とconfig pluginでNDEF URIを読みます。受け付けるのは`https://remori.jp/p/{id}`と`https://remori.jp/r/{id}`だけです。別ホスト、HTTP、クエリ、fragment、ポート、複数URL、Textレコードだけのタグは登録に使いません。
- 本は先に`GET /api/p/{id}/view`を読み、持ち主なら確認を省きます。未登録だけ確認後に`POST /api/p/{id}/link`（`{"code":null}`）、コード付きは`{"code":"..."}`、買い足しは`/attach`です。REMORIは登録済みなら`/open`で開き、未登録なら確認後に`/link`→`/open`と進みます。読み取りだけでは所有権を変更しません。
- 解錠のしるしはメモリにだけ持ちます。期限はサーバーの`expiresAt`か30分の早いほうです。期限切れ・ログアウト・アカウント切替・アプリ再起動で消えます。前面復帰時にも確認します。ホーム読み取りには`X-Remori-Open`を付けます。
- 仮ホームは本の数だけです。冊数は`GET /api/home`の`bookCount`から読みます（2026-10-17 サーバー側を追加）。読めないときは「本の数を、いまは確かめられないよ。」と表示し、0冊と決めつけません。
- アプリ外のタッチはUniversal Linkの設定と同じ画面への振り分けまで実装しています。サーバーのApple associationファイルが公開されるまでは、アプリ内スキャンを使います。

画面はWebViewを使いません。`src/app/globals.css`の色・余白・文字寸法、Zen Maru Gothic 700 / Nunito 800を使っています。絵は`public/remori/`の既存WebPのコピーです。`assets/icon.png`も同じ`normal.webp`を背景色#fffefc上でPNGに変換したものです。新しい絵は描いていません。

## ローカルで動かす

Node.js 22.13以上（検証は24.19）、npmを使います。リポジトリのルートではなく`mobile/`で実行します。

```sh
cd mobile
npm ci
cp .env.example .env.local
npx expo start --dev-client
```

`.env.local`はGit管理外です。変数は以下の3つです。`.env.example`には名前だけを置いています。

| 名前 | 値の入手先・意味 |
| --- | --- |
| `EXPO_PUBLIC_API_BASE` | Web APIのorigin。空なら`https://remori.jp`。開発時だけHTTPのlocalhost / 127.0.0.1も可 |
| `EXPO_PUBLIC_SUPABASE_URL` | Webと同じSupabaseプロジェクトのProject URL |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | 同じプロジェクトのpublishable key。service role / secret keyではない |

Expoの`EXPO_PUBLIC_*`はアプリに含まれる公開設定です。秘密の鍵は入れません。設定がない場合も挨拶・入力画面は開きますが、メール送信は行いません。Supabaseのメールテンプレートは`{{ .Token }}`を含むOTP、コード長は6桁に設定してください（Webと共通）。

## 社長のiPhoneに入れる（Windowsでも可）

NFCは**Expo GoやiOSシミュレータでは確認できません**。NFC対応のiPhoneとApple Developer Programの個人登録、Expoアカウントが必要です。以下は社長のPCで行います。Apple/Expoへのログインやビルド送信はこの作業では実行していません。

1. Expoアカウントを作り、Apple Developer Programの個人登録を完了します。Apple Team IDをサーバー担当へ渡します（秘密鍵ではありません）。App IDは`jp.remori.app`、NFC Tag ReadingとAssociated Domainsを有効にします。
2. Expoのプロジェクトは作成済みです（2026-10-17、組織`remori-official`・プロジェクト`remori`。`app.json`に`owner`と`extra.eas.projectId`を入れた）。`mobile/`で`npx eas-cli@latest login`だけ行います（パスワードは本人が入力）。`init`はやり直さない。
3. ExpoのEnvironment variablesに上の3変数を登録します（ログイン後、Claudeが`eas env:create`で`.env.local`の値を画面に出さずに入れる）。`preview`には確認対象、`production`には本番と同じSupabase / APIの公開設定を入れます。`development`も必要に応じて同じ手順で設定します。EASへ`.env.local`の自動持ち込みを当てにしません。
4. `npx eas-cli@latest device:create`の案内URLをiPhoneで開き、端末を登録します。
5. `npx eas-cli@latest build --platform ios --profile preview`を実行します。Appleログイン・証明書・Provisioning Profileの作成は本人がEASの案内に沿って行います。証明書と署名鍵はEAS Credentialsに置き、Gitやチャットに貼りません。端末を増やしたらビルドし直します。
6. ビルド完了URL / QRから同じiPhoneにインストールします。`preview`はMetroサーバーなしで動きます。起動後、本人のメールでOTPログインし、実物の本とREMORIの底で確かめます。

開発用なら`--profile development`でビルドし、PCで`npx expo start --dev-client`を起動します。iPhoneとPCを同じネットワークに置き、必要ならiOSのデベロッパモードを有効にします。native module・権限・pluginを変えたときはアプリを再ビルドします。

TestFlightに移すときは、App Store Connectで同じbundle IDのアプリを作成し、次を実行します。

```sh
npx eas-cli@latest build --platform ios --profile production
npx eas-cli@latest submit --platform ios --profile production --latest
```

EAS SubmitでApp Store Connectのアプリを選び、アップロード後にTestFlightの内部テスターへ追加します。Appleの審査・処理時間や外部テスター審査は別途必要です。秘密鍵（App Store Connect API keyを使う場合も含む）はEAS側で管理します。

## Androidに入れる

同じコードで、package は`jp.remori.app`です。NFC・ネットに加え、「いまいる場所」を押したときだけ前面の位置情報を求めます。写真はAndroid Photo Pickerを使い、写真全体・カメラ・マイクへの権限は除外しています（`app.json`の`blockedPermissions`）。

1. `npx eas-cli@latest build --platform android --profile preview`（`preview`はAPKなので、できたURLから社長のAndroidに直接入れられる。Google Play Consoleは要らない）
2. アプリの外のタッチ（App Links）は、`https://remori.jp/.well-known/assetlinks.json`に署名の指紋を置いてから働く。指紋は最初のAndroidの組み立てのあと`npx eas-cli@latest credentials`で見る。Google Playで配るときは、Google Playの署名鍵の指紋も足す（Play Consoleの「アプリの完全性」）
3. Google Playに出すときは`--profile production`（AAB）で組み立て、Play Consoleの「クローズドテスト」に上げる（12人が14日間続けて試す）

## 実機で確かめること

- 本/底それぞれの初回登録、二度目のタッチ、他アカウントのもの・存在しないID。確認を取り消しても登録されないこと。
- NFCのOSシート、キャンセル・連続タッチ・画面切替中の取消、ケース越しの読み取り。URLの形式はNTAGへ実際に書かれたものでも確認します。
- OTP貼り付け・自動入力・再送待ち。アプリ再起動後もログインが続くこと、期限前の更新、オフラインからの復帰、ログアウト後の再起動ではログイン画面になること。
- 30分後とアプリ再起動後はホームが閉じること。別のアカウントへ解錠のしるしを引き継がないこと。
- Universal Linksはassociation公開後に、アプリ終了中・起動中・同じ底への繰り返しタッチを確認します。
- VoiceOver、文字拡大、キーボード、端末の安全領域。こちらのWeb撮影で実機の操作感までは検証していません。

## 確認コマンドと画面見本

```sh
npx tsc --noEmit
npm run lint
npm test
npx expo-doctor
npx expo export --platform ios
npx expo export --platform android
npm run review
npm run review:compare
```

`npm run review`はExpo Webをポート8087で起動し、Chromiumで390×844の既存54画面と第4段10画面、入力・戻る・並べ替え・再送・会話・結ぶ・動画の操作を確認します。第1段のPNGは`review/1014_08/`、前半のPNGは`review/1017_01/`、後半のPNGとmanifestは`review/1017_02/`、第4段は`review/1017_03/`です。`npm run review:compare`はウェブの開発見本をポート3007で起動し、左右比較（各390×844）も作ります。先にルートでも`npm ci`を済ませてください。Chromiumがなければ`npx playwright install chromium`を先に実行します。任意のChromiumは`CHROMIUM_PATH`で指定できます。

`/review?screen=book-confirm`などの見本は**開発Web限定**です。NFC・ログイン・APIは見本の状態で、本番へのリクエストはありません。リリースビルドとiPhoneではホームへ戻ります。通常のWeb起動も画面確認向けで、セッションはメモリだけ、NFCは案内のみです。

検証結果は`review/1014_08/README.md`。現環境ではExpo APIとReact Native Directoryへの接続が制限され、`expo-doctor`は19/21通過、外部通信が必要な2項目は未確認です。ネットワーク制限のない配布用PCでも再実行してください。iOS JS出力の成功は、Apple署名付きネイティブビルドや実機NFCの成功を保証するものではありません。

## 第3段の前半で増えたもの

- `view`の5状態→呼び名→旅の登録→旅行前→写真選択を、ネイティブ画面でつなぎました。新しいルートは`src/app/p/[pageId].tsx`です。ホームから動画へのリンクはありません。
- 地図はMapLibre Native 11（iPhone・Android）。OpenFreeMapの鍵なしタイル、ウェブの色・レイヤーをコピーした`src/lib/map-style.ts`、帰属表示を使います。検索はボタンでのみ行い、ピンの移動後に逆引きします。現在地は前面だけで、拒否しても地名入力は使えます。
- 写真と動画あわせて10、動画3本、各30秒、各50MB。現在のウェブ`CollectStep.tsx`には縮小・再圧縮の処理がないため、アプリも勝手な縮小寸法は加えていません。Pickerは品質1・編集なし・iOSはcurrent representationで、原本の形式と解像度を維持します（OSが変換する場合は実機で確認）。
- 撮影日時は写真のEXIF・動画MP4/MOVの作成日時から読みます。更新日時は旅の前後1日内だけ。Pickerが作った一時コピーの更新日時は撮影日時として使いません。不明なら「日時なし」で手動移動できます。写真一覧全体への権限は求めません。
- 選択したファイルのコピーと送信進捗は端末内のアプリ専用領域へ、アカウント・ページ別に置きます。再起動後は同じアカウントでページを再スキャンすると再開できます。ログアウトで別の人に引き継ぎません。成功したコピーと、選択から外したコピーは消します（端末の元の写真は消しません）。端末からアプリを削除すると未送信のコピーも消えます。
- 署名URLへのPUTにはBearerを付けません。登録の返事が失われたら、同じpathでPOSTを再送して重複を避けます。並べ替えが失敗した場合も選択と順を保ちます。

地図・写真・動画のネイティブモジュールを追加したので、既存の第1段アプリにはEASで**再ビルド**が必要です。Expo GoでのNFC確認はできません。iOS/AndroidのexportはJavaScriptとアセットの確認で、署名付きネイティブビルド・実機確認は別です。

## 残る作業・サーバーへの提案

今回の範囲に必要なAPIはすべてあります。`cooking`以降も「話す・この旅のあなた・動画作成待ち・結ぶ・3/6ページのお祝い」まで実装しました。第4段で「また出会う」（23）と話したこと、アカウント削除・ログアウトも追加しました。ホームの本棚・地図の本番画面は今回の範囲外です。

長い中断で署名が期限切れになり、Storage未到着を確認できた場合は新しいURLを受け取ります。送信失敗・選択取消でDBに未登録のStorageオブジェクトが残る可能性があるため、サーバー側の期限付き掃除（または同じpathの再署名API）を提案します。今回サーバーは変更していません。

実機手順と検証結果：[`review/1017_01/README.md`](review/1017_01/README.md)。

第3段後半の実装・比較画像・実機手順：[`review/1017_02/README.md`](review/1017_02/README.md)。会話は`expo/fetch`のNDJSON、紐は`react-native-svg`で描画します。SVGを追加したため開発ビルドを作り直してください。

## 第2段：一画面のホーム（1017_05）

底をスキャンしたあと、挨拶・旅数・本を抱えたREMORI・覚えていること・本棚・行った場所を縦スクロールなしで表示します。本棚は二冊から。小さい画面ではロゴ・余白・REMORI・本棚を縮め、場所の入口を一行にします。目次・振り返り・地図はホームの上で開きます。ホームから旅の中身へ進むリンクはありません。

`npm run review:home`で390×844 / 375×667の見本とデザイン画像との比較を作れます。[検証結果・実装上の判断・実機手順](review/1017_05/README.md)も参照してください。以前の「仮ホームは本の数だけ」「ホームの本番画面は範囲外」は、この段階で置き換わります。

第4段の比較画像・アカウント管理の配置案・実機手順：[`review/1017_03/README.md`](review/1017_03/README.md)。本の中身は背景化・別画面への移動で閉じ、再スキャンで開きます。HomeEntryの「アカウント」と、REMORIから開いたホーム上部の「アカウント」から削除とログアウトに進めます。

## 本をなくしたとき（1017_06）

底から開いたホームの「本をなくしたとき」から、説明→旅をえらぶ→新しいページにタッチ→確認→完了へ進みます。確認後だけ `POST /api/relink` を送り、この流れで成功した旅だけに「つなぎ直し済み」を付けます。ホームへ戻ると本の一覧を読み直します。

`npm run review:relink` で6画面・2寸法のPNG、正の絵との左右比較、エラー7種類と連打・取消の操作を確認できます。[検証結果と実機手順](review/1017_06/README.md)。
