# 操作音の出どころと使い方（1106）

12操作 × 2テイク。従来の正弦波とノイズによる音はすべて差し替えた。一般タップ・エラー・音声入力開始は引き続き触覚だけ。BGMは対象外。

- **soft-sounds / Corey Epstein**：作者自身の[公式配布](https://github.com/coreyepstein/soft-sounds/tree/f73f309fac6d526cc85c019219fa2b686ca75420)。Google Geminiの動画音声から作者が抽出・編集した生成Foleyで、実録ではない。今回は `foley/` と `cards/` だけを使用し、生成音楽の `ui/`・`drones/` は使っていない。
- **VCSL / Versilian Studios LLC**：[公式配布](https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e)。ウッドブロックとハンドチャイムを録音したアコースティック素材。
- 両配布とも **CC0 1.0**。商用利用・編集・製品への同梱可、クレジット表示不要。[soft-soundsの原文](https://github.com/coreyepstein/soft-sounds/blob/f73f309fac6d526cc85c019219fa2b686ca75420/LICENSE)／[VCSLの原文](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/LICENSE)。原本はすべてこの公式リポジトリから取得した。

同じ操作でもA/Bを交互に使う。読み込み失敗や音声入力による中断では順番を進めない。消音スイッチ・操作音オフ・読み上げ・動きを減らす設定は尊重し、音声入力・BGM試聴・動画再生中は鳴らさない。

| 場面 | 同梱音 | 音と原本（公式の固定版） | 利用条件 |
| --- | --- | --- | --- |
| 本の目次をめくる | [page.wav](page.wav) | 厚手の紙が一枚めくれるFoley：[paper-1.mp3](https://raw.githubusercontent.com/coreyepstein/soft-sounds/f73f309fac6d526cc85c019219fa2b686ca75420/sounds/foley/paper-1.mp3) | CC0 1.0・商用可・表示不要 |
| 本の目次をめくる | [page-alt.wav](page-alt.wav) | 厚手の紙が一枚めくれるFoley：[paper-2.mp3](https://raw.githubusercontent.com/coreyepstein/soft-sounds/f73f309fac6d526cc85c019219fa2b686ca75420/sounds/foley/paper-2.mp3) | CC0 1.0・商用可・表示不要 |
| REMORIにさわる | [touch.wav](touch.wav) | オークの机を指でそっとたたくFoley：[tap-1.mp3](https://raw.githubusercontent.com/coreyepstein/soft-sounds/f73f309fac6d526cc85c019219fa2b686ca75420/sounds/foley/tap-1.mp3) | CC0 1.0・商用可・表示不要 |
| REMORIにさわる | [touch-alt.wav](touch-alt.wav) | オークの机を指でそっとたたくFoley：[tap-2.mp3](https://raw.githubusercontent.com/coreyepstein/soft-sounds/f73f309fac6d526cc85c019219fa2b686ca75420/sounds/foley/tap-2.mp3) | CC0 1.0・商用可・表示不要 |
| 読み取り成功 | [scan.wav](scan.wav) | ハンドチャイムを一度鳴らした短い余韻：[sus_C5_r01_main.wav](https://raw.githubusercontent.com/sgossner/VCSL/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Hand%20Chimes/sus_C5_r01_main.wav) | CC0 1.0・商用可・表示不要 |
| 読み取り成功 | [scan-alt.wav](scan-alt.wav) | ハンドチャイムを一度鳴らした短い余韻：[sus_D5_r01_main.wav](https://raw.githubusercontent.com/sgossner/VCSL/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Hand%20Chimes/sus_D5_r01_main.wav) | CC0 1.0・商用可・表示不要 |
| 新しい気づきが届く | [insight.wav](insight.wav) | 高めのハンドチャイムの小さな余韻：[sus_E5_r01_main.wav](https://raw.githubusercontent.com/sgossner/VCSL/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Hand%20Chimes/sus_E5_r01_main.wav) | CC0 1.0・商用可・表示不要 |
| 新しい気づきが届く | [insight-alt.wav](insight-alt.wav) | 高めのハンドチャイムの小さな余韻：[sus_F#5_r01_main.wav](https://raw.githubusercontent.com/sgossner/VCSL/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Hand%20Chimes/sus_F%235_r01_main.wav) | CC0 1.0・商用可・表示不要 |
| 旅が本のページに結ばれた瞬間 | [bind.wav](bind.wav) | 絹の布が流れるFoleyと、ハンドチャイムの余韻：[sus_C4_r01_main.wav](https://raw.githubusercontent.com/sgossner/VCSL/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Hand%20Chimes/sus_C4_r01_main.wav) ＋ [whoosh-3.mp3](https://raw.githubusercontent.com/coreyepstein/soft-sounds/f73f309fac6d526cc85c019219fa2b686ca75420/sounds/foley/whoosh-3.mp3) | CC0 1.0・商用可・表示不要 |
| 旅が本のページに結ばれた瞬間 | [bind-alt.wav](bind-alt.wav) | 絹の布が流れるFoleyと、ハンドチャイムの余韻：[sus_A4_r01_main.wav](https://raw.githubusercontent.com/sgossner/VCSL/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Hand%20Chimes/sus_A4_r01_main.wav) ＋ [whoosh-4.mp3](https://raw.githubusercontent.com/coreyepstein/soft-sounds/f73f309fac6d526cc85c019219fa2b686ca75420/sounds/foley/whoosh-4.mp3) | CC0 1.0・商用可・表示不要 |
| 写真・動画や言葉を送る | [send.wav](send.wav) | 一枚のカードを前へ配るFoley：[deal-1.mp3](https://raw.githubusercontent.com/coreyepstein/soft-sounds/f73f309fac6d526cc85c019219fa2b686ca75420/sounds/cards/deal-1.mp3) | CC0 1.0・商用可・表示不要 |
| 写真・動画や言葉を送る | [send-alt.wav](send-alt.wav) | 一枚のカードを前へ配るFoley：[deal-2.mp3](https://raw.githubusercontent.com/coreyepstein/soft-sounds/f73f309fac6d526cc85c019219fa2b686ca75420/sounds/cards/deal-2.mp3) | CC0 1.0・商用可・表示不要 |
| 返事の冒頭が届く | [reply.wav](reply.wav) | 木の机に指先が触れる小さなFoley：[tap-3.mp3](https://raw.githubusercontent.com/coreyepstein/soft-sounds/f73f309fac6d526cc85c019219fa2b686ca75420/sounds/foley/tap-3.mp3) | CC0 1.0・商用可・表示不要 |
| 返事の冒頭が届く | [reply-alt.wav](reply-alt.wav) | 木の机に指先が触れる小さなFoley：[tap-4.mp3](https://raw.githubusercontent.com/coreyepstein/soft-sounds/f73f309fac6d526cc85c019219fa2b686ca75420/sounds/foley/tap-4.mp3) | CC0 1.0・商用可・表示不要 |
| 写真や答えを選ぶ | [select.wav](select.wav) | 弱くたたいたウッドブロックの短い接点：[wood_click_pp_rr1.wav](https://raw.githubusercontent.com/sgossner/VCSL/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Woodblock/wood_click_pp_rr1.wav) | CC0 1.0・商用可・表示不要 |
| 写真や答えを選ぶ | [select-alt.wav](select-alt.wav) | 弱くたたいたウッドブロックの短い接点：[wood_click_pp_rr2.wav](https://raw.githubusercontent.com/sgossner/VCSL/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Woodblock/wood_click_pp_rr2.wav) | CC0 1.0・商用可・表示不要 |
| 長押しで写真・動画を持ち上げる | [lift.wav](lift.wav) | カードを持ち上げる短い摩擦のFoley：[hover-1.mp3](https://raw.githubusercontent.com/coreyepstein/soft-sounds/f73f309fac6d526cc85c019219fa2b686ca75420/sounds/cards/hover-1.mp3) | CC0 1.0・商用可・表示不要 |
| 長押しで写真・動画を持ち上げる | [lift-alt.wav](lift-alt.wav) | カードを持ち上げる短い摩擦のFoley：[hover-2.mp3](https://raw.githubusercontent.com/coreyepstein/soft-sounds/f73f309fac6d526cc85c019219fa2b686ca75420/sounds/cards/hover-2.mp3) | CC0 1.0・商用可・表示不要 |
| 写真・動画を置く | [place.wav](place.wav) | カードが机に置かれるFoley：[land-1.mp3](https://raw.githubusercontent.com/coreyepstein/soft-sounds/f73f309fac6d526cc85c019219fa2b686ca75420/sounds/cards/land-1.mp3) | CC0 1.0・商用可・表示不要 |
| 写真・動画を置く | [place-alt.wav](place-alt.wav) | カードが机に置かれるFoley：[land-2.mp3](https://raw.githubusercontent.com/coreyepstein/soft-sounds/f73f309fac6d526cc85c019219fa2b686ca75420/sounds/cards/land-2.mp3) | CC0 1.0・商用可・表示不要 |
| 選んだ写真・動画を送り終える | [uploaded.wav](uploaded.wav) | カードが落ち着く接点と摩擦のFoley：[land-3.mp3](https://raw.githubusercontent.com/coreyepstein/soft-sounds/f73f309fac6d526cc85c019219fa2b686ca75420/sounds/cards/land-3.mp3) | CC0 1.0・商用可・表示不要 |
| 選んだ写真・動画を送り終える | [uploaded-alt.wav](uploaded-alt.wav) | カードが落ち着く接点と摩擦のFoley：[land-4.mp3](https://raw.githubusercontent.com/coreyepstein/soft-sounds/f73f309fac6d526cc85c019219fa2b686ca75420/sounds/cards/land-4.mp3) | CC0 1.0・商用可・表示不要 |
| 待っていた動画ができる | [videoReady.wav](videoReady.wav) | 低めのハンドチャイムが静かに収まる余韻：[sus_D4_r01_main.wav](https://raw.githubusercontent.com/sgossner/VCSL/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Hand%20Chimes/sus_D4_r01_main.wav) | CC0 1.0・商用可・表示不要 |
| 待っていた動画ができる | [videoReady-alt.wav](videoReady-alt.wav) | 低めのハンドチャイムが静かに収まる余韻：[sus_E4_r01_main.wav](https://raw.githubusercontent.com/sgossner/VCSL/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Hand%20Chimes/sus_E4_r01_main.wav) | CC0 1.0・商用可・表示不要 |


## 編集と再生成

- モノラル44.1kHz PCM16。80Hz以下の低い揺れと7kHz以上の鋭さを抑え、突出する接点は軽く圧縮。冒頭の空白を整理し、立ち上がり3msと末尾をフェード。再生速度・音程は変えていない。
- 常時の小さな操作は木・紙にとどめ、読み取り・気づき・完成・結ぶ場面だけ短いチャイムを使う。すべてピーク−17dBFS以下、実効値−42.7〜−32dBFS。自然な接点を一律の実効値に引き上げない。
- `bind` は0msから布が流れ、150msからチャイムが鳴る1秒。思い出動画にもこの同じ音を渡す。
- [manifest.json](manifest.json) に全24音の実測音量・長さ・SHA-256と参照原本、[source-recordings.json](source-recordings.json) に全26原本の公式URL・ライセンスURL・SHA-256・生成／実録の別を記録した。
- 再生成は `source-recordings.json` の公式固定版から、指定の `path` に原本を保存して `node mobile/assets/sounds/generate.mjs <原本ディレクトリ>`。ffmpegが必要。原本のハッシュが違えば停止する。旧方式の波形合成は行わない。
