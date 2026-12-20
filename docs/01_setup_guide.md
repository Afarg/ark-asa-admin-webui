# ARK: Survival Ascended 個人サーバー 手順書

対象フォルダ: `D:\game_server\ark\ascended`(以下 `<root>`)
構築日: 2026-12-17 / Steam App ID `2430930` / buildid `27451074` / ARK Version 102.6

## 1. フォルダ構成

```
<root>\
├── steamcmd\          SteamCMD (Valve 公式配布)
├── server\            サーバー本体 (約 13.8 GiB)
├── scripts\           common.ps1 / rcon.ps1 / stop_server.ps1 / backup.ps1 / init_config.ps1
├── docs\
├── backups\           <yyyyMMdd_HHmmss>_<タグ>\
├── start_server.bat
├── stop_server.bat
└── update_server.bat
```

## 2. 日常操作

| 操作 | 実行するもの |
|---|---|
| 起動 | `start_server.bat` |
| 安全停止 (SaveWorld → DoExit) | `stop_server.bat` |
| 更新 (停止確認 → バックアップ → SteamCMD) | `update_server.bat` |
| バックアップ | `powershell -NoProfile -ExecutionPolicy Bypass -File <root>\scripts\backup.ps1` |
| RCON コマンド | `powershell -NoProfile -ExecutionPolicy Bypass -File <root>\scripts\rcon.ps1 ListPlayers` |

- 起動後、`server\ShooterGame\Saved\Logs\ShooterGame.log` に `advertising for join` が出れば接続可能。実測は起動から約 2 分。
- 停止は必ず `stop_server.bat` を使う。コンソール窓を閉じる・タスクマネージャーで終了すると、直前の自動セーブ以降が失われる可能性がある。
- `stop_server.bat` は SaveWorld の応答 `World Saved` を確認できない場合、停止せずに終了コード 1 を返す(起動処理中で RCON が未応答の場合など)。強制終了はしない。
- PC のシャットダウンや再起動の前にも `stop_server.bat` を実行する。

### 管理画面（webui）

この PC のブラウザから、状態表示、起動・停止・再起動、ゲーム設定の編集、起動設定・マップ切替・MOD、プレイヤーの確認と BAN、バックアップと復元、更新ができる（設計: `04_admin_webui_design.md` の Phase 3 まで）。Node.js 22 が必要で、追加パッケージは不要。管理画面を更新した後は、黒いウィンドウを閉じて起動し直す。

1. `<root>\webui\start_webui.bat` を実行する（黒いウィンドウは開いたままにする）。
2. この PC のブラウザで `http://127.0.0.1:8091` を開く。
3. 初回は管理画面用のパスワードを自分で設定し（8 文字以上。ゲームのパスワードとは別のもの）、ログインする。

| 操作 | 内容 |
|---|---|
| 起動 | `start_server.bat` を実行する。接続可能になるまで数分かかる |
| 今すぐ停止 / 5分後に停止 / この時刻に停止（ダッシュボードの「再起動と停止」） | `scripts\stop_server.ps1` を実行する（SaveWorld → DoExit）。予約停止はゲーム内チャットに英語で通知する |
| ワールド保存 | RCON `SaveWorld`（60 秒に 1 回まで） |
| 今すぐ再起動 / 5分後 / 時刻指定 | 安全停止 → 未反映の変更を INI に書き込み → 起動 |

**ゲーム設定の変更**

1. 「ゲーム設定」タブで値を変え、下端に出る「内容を確認して保存」を押す（全項目が並ぶ。「よく使う項目だけ表示」で絞れる）。保存すると、次の操作を選ぶ案内が画面上部に出る。
2. サーバーが停止中なら、INI をバックアップしてすぐ書き込む。
3. 稼働中は INI に書かず「未反映の変更」になる。案内の「今すぐ再起動して反映」「5分後に再起動」「この時刻に再起動」「あとで」から選ぶ。「あとで」の場合は次の停止・再起動で反映し、画面上部の黄色い欄を開くと確認・破棄できる。
4. `stop_server.bat` など画面以外で停止した場合は自動で反映しない。黄色い欄の「今すぐ書き込む」を押す。
5. 「設定ファイル側の値が変わったため保留中」と出たら、「この画面の値で上書き」か「破棄」を選ぶ。

- 既定値と同じ値は、サーバーが終了時に INI から行を削除する。画面では「今の値」と「初期値」が同じになる。
- 手で戻すときの INI の控えは `backups\webui_ini\`。反映時は `backups\<日時>_webui_apply\` に全体も取る。
- Game.ini の項目（繁殖など）がゲームに効くことは未確認。
- パスワードを変更して未反映の間、新しい値は `webui\data\pending_changes.json` に平文で保存される。

**プレイヤー**: 接続者の一覧とキック、チャット / 画面中央メッセージの送信（半角のみ）。キックと BAN は実際の参加者では未確認。

**マップ切替**（「起動・マップ」タブ）

- 選べるのは無料の 8 つ: `TheIsland_WP` `ScorchedEarth_WP` `TheCenter_WP` `Aberration_WP` `Extinction_WP` `Ragnarok_WP` `Valguero_WP` `Genesis_WP`。サーバー本体に同梱済みで追加ダウンロードはない。有料マップは画面にも出ず、`start_server.bat` も起動を拒否する。
- 稼働中は「今すぐ / 5分後 / 時刻指定」を選ぶ。安全停止 → バックアップ（`webui_mapswitch`）→ 切替 → 起動の順。停止中に切り替えた場合は起動しない。
- マップごとにセーブは別で、戻せば続きから遊べる。キャラクターやアイテムは引き継がれない。
- 実機で切り替えて起動を確認したのは ScorchedEarth と TheIsland。残り 6 マップは未起動。Ragnarok などは必要メモリが大きい可能性がある。

**起動設定**: 最大人数、BattlEye、参加可能機種、放置キック、参加許可制。次回の起動から有効。保存先は `webui\config\launch_overrides.cmd` で、`start_server.bat` の手動実行にも使われる。このファイルがある間は bat 冒頭の値より優先する（画面の「初期の設定に戻す」で削除）。

**MOD**（「MOD」タブ）

- 検索を使うには、CurseForge の API キーを <https://console.curseforge.com/> で取得し（申請と審査が必要な場合がある）、`webui\.env` の `CURSEFORGE_API_KEY=` のすぐ後ろに貼って保存し、画面の「貼ったので確認する」を押す。`.env` は他人に渡さない。
- 「MOD を探して追加」で検索して「追加」を押すか、「番号を直接入力して追加」を使う（キーが無くても使える）。有料と判別できた MOD は追加できない。「有料かは未確認」のものは CurseForge のページで確認する。
- 有効/無効と順序（上が優先）を決めて「MOD の構成を保存」。構成が変わる場合は先にバックアップ（`webui_mods`）を取る。次回起動でサーバーが自動取得する。
- 起動しなくなった場合は「前回保存する前の構成に戻す」を押してから再起動する。MOD を外すと、その MOD のものがワールドから消える可能性がある。
- 実際の MOD を入れた動作は未確認。

**BAN・管理者・参加許可**（「プレイヤー」タブ）

- BAN / 解除は稼働中に RCON で実行する。画面の一覧は、この画面から実行した分の控え。
- 管理者リストは `server\ShooterGame\Saved\AllowedCheaterAccountIDs.txt`、参加許可リストは `server\ShooterGame\Binaries\Win64\PlayersExclusiveJoinList.txt`（EOS ID を1行ずつ。反映は再起動後）。
- 「管理コマンド」は `GetChat` `ListPlayers` `SetTimeOfDay` `DestroyWildDinos` のみ。

**更新**: ダッシュボードの「更新があるか確認」「更新する」。実行すると `update_server.bat`（`preupdate` バックアップ + SteamCMD validate）を呼び、稼働中だった場合は停止して更新後に起動する。失敗した場合は起動しない。ログは `backups\webui_log\update_last.log` と `steamcmd\update_last.log`。

**バックアップ**

- 「今すぐバックアップ」は `backup.ps1 -Tag manual` を実行する。画面の「きっかけ」はタグを日本語にしたもの。
- 復元は、範囲（ワールドのみ / 設定のみ / 両方）を選び（ワールドは、そのバックアップに含まれるマップだけを置き換える）、「復元する」を押して、表示される `RESTORE-日時` を入力する。サーバーを安全停止し、現状を `webui_prerestore` として退避してから置き換える。**復元後は停止したまま**なので、確認して起動する。
- 復元は模擬データでのみ確認済みで、実ワールドでは未実施。
- 古いバックアップは自動で消えない。1 回あたり約 250〜380 MB。

**予約と画面の注意**

- 停止・再起動の予約は 1 つだけで、管理画面のウィンドウを閉じると消える（タスクスケジューラには登録しない）。
- 管理画面を閉じても ARK サーバーは止まらない。先にサーバーを停止する。
- パスワードを忘れた場合は、管理画面を終了して `webui\config\webui_auth.json` を削除し、初回設定をやり直す。
- 5 回続けて間違えると 5 分間ログインできない。ログインは 2 時間操作がないと切れる（画面を開いている間は自動更新のため切れない）。
- 操作履歴は `backups\webui_log\op_*.json`、直近の起動バッチの出力は同フォルダの `start_last.log`。
- 「ポート 8091 は使用中」と出る場合は、管理画面が既に起動している。
- 保守: 画面は `webui\public\`、処理は `webui\server\`（`server.js` が入口、`server_control.js` が操作全般と排他ロック、`settings.js` と `ini_doc.js` が設定の読み書き、`param_schema.js` が項目定義、`backups.js` が一覧と復元、`scheduler.js` が予約、`launch.js` が起動設定・マップ・MOD（許可マップの一覧もここ。`start_server.bat` の一覧と揃える）、`lists.js` が ID リスト、`ark_status.ps1` が状態取得）。`start_server.bat` の改修前の控えは `backups\script_originals\`。編集できる項目を増やすには `param_schema.js` に追加する。`server\` を変えた場合は `start_webui.bat` を起動し直す（`public\` だけならブラウザの再読み込みでよい）。動作確認で別ポートを使う場合は環境変数 `WEBUI_PORT` を指定する。

## 3. パスワードと設定

パスワードは初期構築時にランダム生成し、次のファイルだけに保存している(本書には記載しない)。

`<root>\server\ShooterGame\Saved\Config\WindowsServer\GameUserSettings.ini`

| キー (`[ServerSettings]`) | 用途 |
|---|---|
| `ServerPassword` | 参加パスワード(参加者に伝える) |
| `ServerAdminPassword` | 管理者 / RCON パスワード(共有しない) |
| `RCONEnabled=True` / `RCONPort=27020` | RCON(管理画面が使用) |

- サーバー名は `[SessionSettings] SessionName=ASA Private Server`。
- **ini の編集は停止中に行う。** サーバーは終了時に ini を現在値で書き戻す。
- 書き戻し時に、初期ファイルに書いた `XPMultiplier=1.0` `TamingSpeedMultiplier=1.0` `HarvestAmountMultiplier=1.0` は削除された(2026-12-17 確認)。キーが無い場合は既定値と扱うこと。
- `backups\` 内にはパスワードを含む ini の複製がある。`backups\` と ini は他人に渡さない。
- 起動設定(マップ、ゲームポート、最大人数 8、BattlEye)は `start_server.bat` 冒頭の変数（管理画面で保存した場合は `webui\config\launch_overrides.cmd` が優先）で変える。最大人数は ini ではなく `-WinLiveMaxPlayers` が有効。
- 起動できるマップは無料の 8 つ（2 章の「マップ切替」）。現在は `TheIsland_WP`。マップごとにセーブは別になる。

## 4. BattlEye

現在は**有効**(サーバー・クライアントとも標準の状態)。起動ログに `BattlEye successfully started.` が出ることを確認した。

| 選択肢 | サーバー側 | 参加者側 | 向き |
|---|---|---|---|
| A. 有効(現状) | 変更なし | 通常起動 | 追加設定なしで参加させたい場合 |
| B. 無効 | `start_server.bat` で `set "BATTLEYE_OPT=-NoBattlEye"` | Steam の起動オプションで BattlEye なしを選ぶ | BattlEye が原因の切断や不調が出る場合。チート対策は無くなる |

サーバーと参加者の BattlEye の状態が一致しないと接続に失敗するという報告がある(コミュニティ情報。本環境では未検証)。

## 5. 接続方法(いずれも実機のクライアントからは未検証)

1. サーバー一覧で「非公式 (Unofficial)」を選び、`ASA Private Server` を検索して参加パスワードを入力する。一覧への反映には数分かかることがある。
2. ゲーム内コンソール(設定でコンソールアクセスを有効化し `~` キー)で `open <IPアドレス>:7777`。同じ PC なら `127.0.0.1`、LAN / Hamachi なら各アドレス。パスワード付きサーバーではこの方法が使えないという報告がある。

## 6. ネットワークとファイアウォール

### 起動時に実際に待ち受けたポート

| ポート | 用途 | 備考 |
|---|---|---|
| UDP 7777 | ゲーム | |
| UDP 27015 | クエリ | |
| TCP 27020 | RCON | 全アドレス (0.0.0.0) で待ち受け |
| TCP 127.0.0.1:8888 ほか | ループバックのみ | 外部からは接続できない |

wiki は UDP 7778(ピアポート)も挙げているが、今回の起動では待ち受けを確認していない。

### Windows ファイアウォール

2026-12-17 に `scripts\firewall_setup.ps1`(管理者権限が必要)で次の状態にした。

| 規則名 | 内容 | 状態 |
|---|---|---|
| `ARK ASA Server (UDP 7777,27015)` | 受信許可 / UDP 7777, 27015 / プライベート | 有効 |
| `ArkAscendedServer`(TCP・UDP の 2 件) | 初回起動後に存在を確認した全ポート許可(経緯は未確認) | 無効化(削除はしていない) |

- RCON (TCP 27020) の許可規則は作っていない。RCON は `127.0.0.1` から使う。
- 次回起動時に許可ダイアログが出たり規則が増えたりしないかは未確認。起動後に一度確認する。

### ルーターのポート開放(未実施)

インターネット越しの参加者を直接受ける場合のみ、UDP 7777 と 27015 をこの PC へ転送する(wiki は 7778 も挙げる)。**TCP 27020 は転送しない。** Hamachi 等の VPN を使うなら不要。

## 7. 必要ランタイムと証明書

- Visual C++ 2013 再頒布可能パッケージ (x64): 導入済みを確認。
- DirectX End-User Runtimes (June 2010): `d3dx9_43.dll` `xinput1_3.dll` の存在を確認。
- 証明書: wiki は Amazon の失効リスト `r2m02.crl` を「信頼されたルート証明機関」へ入れるよう案内している。**本環境では入れていない**(システムの証明書ストア変更のため)。起動と公開通知までは成功した。参加できない・一覧に出ない場合に wiki の手順を検討する。

## 8. 動作の実測値 (2026-12-17)

i7-10700K / RAM 32 GB / TheIsland_WP / 新規ワールド / プレイヤー 0 人

| 項目 | 値 |
|---|---|
| 起動 → `advertising for join` | 約 127 秒 |
| メモリ(起動完了約 45 秒後) | ワーキングセット 9.94 GB、ピーク 10.39 GB |
| 安全停止の所要 | 約 37 秒 |
| セーブ 1 ファイル | 約 65 MB |
| バックアップ 1 回(停止直後) | 約 250 MB(サーバーの `.arkrbf` 複製を含む) |

プレイヤー数、経過日数、建築量でメモリは増える。同じ PC で Palworld サーバーや ARK のクライアントを同時に動かすとメモリが不足する可能性がある。

## 9. バックアップと復元

- `backup.ps1` は `Saved` 内の `SavedArks` `Config`(あれば `SaveGames`)を複製する。稼働中は先に SaveWorld を実行する。確実なのは停止中の実行。
- 古いバックアップは自動削除されない。容量を見て手動で整理する。
- 復元: (1) `stop_server.bat` (2) `backup.ps1 -Tag before_restore` (3) 対象バックアップの `SavedArks` を `server\ShooterGame\Saved\` へ上書きコピー (4) 起動。上書き前に対象を必ず確認する。手作業の復元は未テスト。管理画面からの復元は 2 章を参照。

## 10. トラブルシュート

| 症状 | 確認 |
|---|---|
| 起動しない | `ShooterGame.log`、`Saved\Crashes`、空きメモリ |
| RCON が応答しない | 起動完了前でないか、`RCONEnabled` `RCONPort` `ServerAdminPassword` |
| 更新失敗 | `steamcmd\update_last.log`。`Missing configuration` は再実行 |
| 参加できない | バージョン一致、BattlEye の一致、ファイアウォールのプロファイル、証明書(7 章) |

## 出典

- https://ark.wiki.gg/wiki/Dedicated_server_setup (App ID、要件、ランタイム、証明書、ポート)
- https://ark.wiki.gg/wiki/Server_configuration (起動引数、設定キー、マップ名、ini の書き戻し)
- https://ark.wiki.gg/wiki/Console_commands (SaveWorld、DoExit、ListPlayers)
- https://developer.valvesoftware.com/wiki/SteamCMD (SteamCMD の配布元)
- https://steamcommunity.com/app/2399830/discussions/0/599646660884191964 (BattlEye に関するコミュニティ報告の検索結果)
- https://www.gamehostbros.com/guides/games/ark-survival-ascended/connect-to-your-server (接続方法。非公式)
