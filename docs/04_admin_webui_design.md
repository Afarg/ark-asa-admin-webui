# ARK: Survival Ascended 個人鯖 管理Webアプリ 設計書

- 対象: ARK: Survival Ascended（以下 ASA）専用サーバー（Steam App ID 2430930）
- 配置予定: `D:\game_server\ark\ascended\webui\`
- 状態: **Phase 3 まで実装済み（2026-12-17）。Phase 4 は未実装**。実装内容は 0.3〜0.7節が正で（番号が大きい節を優先）、本書の他の節と異なる場合はそちらを優先する
- 作成: 2026-12-17 webapp-engineer
- 関連: Palworld 用管理画面 `D:\game_server\pal\webui\`（設計書 `D:\game_server\pal\docs\09_admin_webui_design.md`）。本アプリはそれとは**別アプリ・別プロセス・別ポート**とする。Pal 側のファイルは一切変更しない。

凡例（仕様の確度）:
- **確認済**: 出典（末尾「21. 出典」）で裏付けが取れたもの
- **準確認**: 公式ではないが複数のホスティング事業者資料・コミュニティで一致しているもの
- **未確認**: 裏付けが取れていないもの。実装フェーズで実機検証してから確定する

---

## 0. 前提として確認した既存資料

### 0.1 ARK 側（別エージェントが構築中。本設計では**読むだけで変更しない**）

2026-12-17 時点で次のファイルを確認した。webui はこれらを「呼び出す・読む」だけにし、書き換えは行わない。

| ファイル | 内容（要約） | webui との関係 |
|---|---|---|
| `ark\ascended\start_server.bat` | 変数 `MAP=TheIsland_WP` / `GAMEPORT=7777` / `MAXPLAYERS=8` / `BATTLEYE_OPT=` を持ち、`ArkAscendedServer.exe %MAP%?listen -port=... -WinLiveMaxPlayers=... -servergamelog -log` で起動。二重起動チェックあり | 起動はこの bat を呼ぶ。起動引数の変更方法は 5.3節・未決事項 U-1 |
| `ark\ascended\stop_server.bat` → `scripts\stop_server.ps1` | RCON で `SaveWorld` → 応答に `World Saved` が含まれるのを確認 → `DoExit` → プロセス終了待ち（既定180秒）。**強制終了はしない**。終了コード 0=停止完了 / 1=失敗 | 停止はこのスクリプトを呼ぶ（Pal 版のように停止ロジックを複製しない） |
| `ark\ascended\update_server.bat` | 稼働中なら拒否 → `scripts\backup.ps1 -Tag preupdate` → SteamCMD `app_update 2430930 validate`（最大3回リトライ） | 更新はこの bat を呼ぶ |
| `scripts\common.ps1` | `Get-ArkProcess`（実行パスが本フォルダの exe と一致する `ArkAscendedServer.exe` のみ）、`Get-IniValue`、`Invoke-ArkRcon`（127.0.0.1、GameUserSettings.ini から RCONPort / ServerAdminPassword を読む） | 稼働判定・RCON はこれを dot-source するラッパー経由で再利用 |
| `scripts\rcon.ps1` | `rcon.ps1 <コマンド>` で RCON 1コマンド実行 | RCON 実行の第一候補 |
| `scripts\backup.ps1 -Tag <tag>` | 稼働中は SaveWorld 後に、`ShooterGame\Saved\{SavedArks,Config,SaveGames}` を `backups\<yyyyMMdd_HHmmss>_<tag>\` に複製 | バックアップはこれを呼ぶ |
| `scripts\init_config.ps1` | GameUserSettings.ini が無い場合のみ初期生成（RCONEnabled=True、RCONPort=27020、ランダムパスワード、ASCII 書き込み） | webui は INI 生成を行わない |
| `server\steamapps\appmanifest_2430930.acf` | SteamCMD マニフェスト（buildid 取得元） | バージョン表示に使用 |

### 0.2 Pal 側（参考にするだけ。変更しない）

`D:\game_server\pal\webui\server\*.js` / `*.ps1`、`public\*`、`config\*.json`、および設計書 7章・9章・10章・18章・19章・20章を確認した。流用可否は 15章にまとめる。

### 0.3 Phase 1 の実装内容と、当初設計との差（2026-12-17）

承認された条件: この PC のみ（127.0.0.1）、ポート 8091、起動引数は表示のみ、INI への書き込みなし。操作手順は `01_setup_guide.md` 2章。

実装ファイル（`webui\`）: `start_webui.bat` / `server\{server,auth,server_control,scheduler,history,paths}.js` / `server\ark_status.ps1` / `public\{index.html,app.js,login.html,login.js,style.css}`。`config\`（認証情報）と `data\`（ops.lock）は実行時に作られる。

| 項目 | 当初設計 | 実装 | 理由 |
|---|---|---|---|
| 予約停止（5分後・時刻指定） | タスクスケジューラの単発タスク（10.4節） | webui プロセス内のタイマー。**webui を閉じると消える**。予約は1つ | タスクスケジューラを変更しない条件のため |
| 予約の通知 | `notify_players.ps1` 流用 | `scripts\rcon.ps1 ServerChat`（英語）。15分前・5分前、15分以内の予約は登録直後、取消時 | 日本語表示が未確認のため |
| 再起動 | Phase 1（14章の API 表） | 未実装。Phase 2（`apply_pending.js` と同時）へ移す | 16章の Phase 1 範囲外 |
| 時刻指定の制約 | 定期再起動との衝突回避 | なし | ARK の定期タスクが未作成 |
| IP 許可リスト | `ip_allowlist.js` 流用、画面と API で編集 | 流用せず、`127.0.0.1` 固定で待受。送信元・Host・Origin を検証。`WEBUI_HOSTS`・ポート変更の設定はなし | この PC のみの条件では編集する対象がない。LAN 公開が必要になったら追加 |
| 管理タブ | IP 許可リスト・パスワード変更・情報 | パスワード変更・情報のみ | 同上 |
| 更新確認・更新・バックアップ操作 | ダッシュボードに配置（3.3節） | ボタンなし | Phase 2〜3 |
| API | 14章 | Phase 1 分に加えて `POST /api/auth/password`。ホストのメモリと予約の照会は `/api/server/status` に統合。`/api/access-control` はなし | PowerShell の起動回数を抑える |

実機で確認した事項（プレイヤー 0 人）: 起動から RCON 応答まで約81秒、稼働中メモリ約10GB、`ListPlayers`・`SaveWorld`（応答 `World Saved`）・`ServerChat`（英語。サーバーログに `SERVER:` 行が出る）、予約停止の発火と安全停止、`SavedArks\TheIsland_WP\TheIsland_WP.ark` の存在（4.1節の最終セーブ取得元）。ゲームクライアント側での通知表示は未確認。

### 0.4 Phase 2 の実装内容と、当初設計との差（2026-12-17）

Phase 2（設定編集と未反映変更、プレイヤー一覧・キック・チャット、バックアップと復元、再起動）を実装した。未決事項は 18章の推奨案（U-4 既定は保留、U-6 `rcon.ps1` 呼び出し、U-7 強制終了なし、U-9 BAN 等は Phase 3、U-10 上限値）。本節は 0.3節より新しく、異なる場合は本節を優先する。

追加ファイル（`webui\server\`）: `ini_doc.js` / `param_schema.js` / `settings.js` / `backups.js`。実行時データ: `webui\data\{pending_changes,last_applied}.json`、`backups\webui_ini\*.bak`。

| 項目 | 当初設計 | 実装 | 理由 |
|---|---|---|---|
| 反映処理 | `cli\apply_pending.js` をタスクスケジューラからも呼ぶ（10章） | webui プロセス内の手順（`server_control.js`）。予約は webui を閉じると消える | タスクスケジューラを変更しない条件のため |
| 反映する場面 | 停止・再起動・更新時 | 画面からの停止・再起動の後、画面からの起動の前、停止中の「今すぐ INI に書き込む」。**`stop_server.bat` など画面以外で停止した場合は自動では反映しない** | — |
| 反映前のバックアップに失敗 | 中止し起動だけ試みる | 同じ。変更は未反映のまま残る | — |
| 衝突検知 | 対象 INI の mtime とハッシュ、値 | キーごとの値の比較のみ（未記載は既定値と同じ扱い） | サーバーが終了時に INI を書き直し、既定値のキーを削除するため |
| 反映後の確認 | 起動5分後に INI を再読込 | 次に画面から停止した後に比較し、履歴の「反映確認」に記録 | 書き戻しは終了時に行われる |
| 履歴 | `change_*.json` | 他の操作と同じ `op_*.json`（種別: 設定変更・設定反映・反映確認など）。パスワードは `***` | 実装の一本化 |
| サーバー名・参加パスワード | 日本語は警告、パスワードは0〜32文字 | サーバー名は半角のみ。パスワードは英数字と `_` `-` の1〜32文字（画面から空にはできない） | ASA の INI で日本語が正しく読まれるか未確認。意図しないパスワードなしを防ぐ |
| チャット | 日本語は実機確認後に判断 | 半角のみ（ダブルクォート不可）、200文字まで | クライアント側の表示を確認できないため |
| 放置キックの連動表示 | 起動引数と連動 | 説明文で「現在は未指定」と表示 | 起動設定は Phase 3 |
| マップ切替のタグ・MOD | 9章 | `webui_mapswitch` / `webui_mods` は未使用 | Phase 3 |
| バックアップ世代削除 | U-5 は maintenance-scheduler と相談 | 未実装。合計サイズと空き容量の表示のみ | 管轄外 |
| 復元 | `restore.ps1` でコピー、後に起動 | `backups.js` で対象フォルダを置き換え（失敗時は元に戻す）。**復元後は停止したまま**。復元元に無いファイルは残らない | 復元内容を確認してから起動できるようにする |
| 再起動 | — | 即時 / 5分後 / 時刻指定。予約は停止と合わせて1つ。保存時に選んだ再起動予約は、未反映の変更がなくなると取り消す | — |
| API | 14章 | `DELETE /api/pending/:id` は `POST /api/pending/discard`。`POST /api/pending/overwrite` を追加 | POST のみ＋Origin 検証に統一 |

検証結果:

- 模擬環境（実 INI のコピー、模擬のプロセスと RCON）: INI の読み書き（対象行以外はバイト一致、UTF-16LE / UTF-8 BOM、重複キー拒否）、停止中の保存、稼働中の保留、破棄、衝突と上書き、停止・再起動での反映、予約再起動の発火、バックアップと復元、入力の拒否、パスワードが応答・履歴に出ないこと。
- 実機（1回）: 停止中に `XPMultiplier=2.0` を書き込み → 起動（約52秒）→ 安全停止 → 値が残ることを確認 → 元の INI に戻した（SHA-256 一致）。`ListPlayers`（0人）、`ServerChat`、`Broadcast` が受け付けられた。
- 未確認: Game.ini の項目がゲームに反映されること、人がいるときの `ListPlayers` の実際の形式と `KickPlayer` に渡す ID、実ワールドへの復元、倍率がゲーム内の挙動に効くこと。

### 0.5 Phase 3 の実装内容と、当初設計との差（2026-12-17）

起動引数（U-1 案A）、MOD、マップ切替、更新確認/適用、BAN・管理者・参加許可リスト、許可リスト方式のコマンドを実装した。追加ファイル: `server\launch.js` / `server\lists.js` / `public\phase3.js`。データ: `webui\config\{launch_profile.json,launch_overrides.cmd,mods.json,mods_previous.json,bans.json}`。

**マップは無料の8つのみ**（依頼者の条件）。`launch.js` の一覧、API、`start_server.bat` の3か所で許可リストを適用する。

| 識別子 | 無料の根拠（Steam ストア appdetails の `is_free`、2026-12-17 確認） |
|---|---|
| TheIsland_WP | 本体 |
| ScorchedEarth_WP | app 2849450 true |
| TheCenter_WP | app 2827030 true |
| Aberration_WP | app 3059650 true |
| Extinction_WP | app 3349320 true |
| Ragnarok_WP | app 3675020 true |
| Valguero_WP | app 3982310 true |
| Genesis_WP | app 4558470「ARK: Genesis Ascended Part 1」true。Wildcard の告知（2025-01-11 ロードマップ）にも "Free Genesis Ascended Part 1" |

有料として除外: Astraeos（app 3483400）、Lost Colony（3583650。価格表示は Expansion Pass 3720100）、Dragontopia（4558490）。いずれも `is_free=false`。

出典: https://store.steampowered.com/api/appdetails?appids=4558470 、 https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1788311419068147 。識別子は ark.wiki.gg の Server configuration / Genesis Ascended Part 1（`Dedicated server setup` ページは古く、Valguero と Genesis を未提供と記載している）。全マップは depot 2430931 に同梱され、追加ダウンロードはない（pak の識別子で確認）。

| 項目 | 当初設計 | 実装 | 理由 |
|---|---|---|---|
| start_server.bat | server-ops が改修 | 依頼者の許可を得て改修。`launch_overrides.cmd` があれば `call`、無料マップ以外は終了コード1。`MODS_OPT` `EXTRA_OPT` を追加。CRLF。控えは `backups\script_originals\` | override が無い場合、起動コマンドが改修前と完全一致することを模擬 exe で確認 |
| 起動設定・MOD の反映 | pending に載せる | 直接保存し、次回起動から有効 | 起動引数は稼働中のサーバーに影響せず、終了時に書き戻されない |
| マップ切替 | pending に登録 | 専用の操作（即時 / 5分後 / 時刻指定）。停止中は切替のみで起動しない | — |
| 起動タイムアウト | マップ切替は20分 | 固定のタイムアウトなし（状態は「起動中」のまま表示） | — |
| MOD の復帰 | 起動失敗を検知して案内 | 「直前の設定に戻す」ボタンのみ | 起動失敗の判定基準が未確認 |
| BAN 一覧 | — | この画面から実行した分の控え（`bans.json`） | サーバー側の BAN ファイルの場所が未確認 |
| ID リストの反映 | pending に載せる | ファイルを直接書き換え（控えあり）、再起動後に反映 | 起動時に読み込むファイル |
| 参加許可リストの場所 | 未確認 | `Binaries\Win64\PlayersExclusiveJoinList.txt`（wiki で確認） | — |
| 参加可能機種・放置キック・参加許可制 | 起動設定 | 同じ | — |
| 更新後の起動 | 常に起動 | 稼働中だった場合のみ起動 | 意図せず起動しないため |
| ワールド復元 | SavedArks を置き換え | **バックアップに含まれるマップのフォルダだけ**を置き換える | 他のマップのセーブを消さないため |
| ops.lock の失効 | 60分 | 3時間 | 更新が長時間になる場合があるため |

検証結果:

- 模擬環境: 無料8マップの起動引数、有料・不正な名前の拒否（API と bat の両方）、起動設定の検証、MOD の順序・有効無効・バックアップ・直前に戻す、ID リスト、BAN/解除、許可外コマンドの拒否、稼働中のマップ切替と予約、他マップを残すワールド復元、更新の成功・失敗。
- 実機: 更新確認と更新を1回（最新のため変化なし、約93秒、ビルド 27451074、pak 不変）。停止中に ScorchedEarth へ切替 → 起動（約96秒、約7.3GB）→ 安全停止 → TheIsland へ戻して override を削除。TheIsland の `.ark` と GameUserSettings.ini は切替前後でハッシュが一致。
- 未確認: 残り6マップの実起動、実際の MOD、参加者がいる状態の BAN/キックと ID の形式、管理者・参加許可リストがゲームに効くこと、BattlEye 無効・参加可能機種などの引数の実際の効果、稼働中のマップ切替（実機）、新しいビルドがある場合の更新。

---

### 0.6 画面の UI/UX 改善（2026-12-18）

画面の見た目と文言は本節が正（3章のワイヤーフレームと 0.3〜0.5節の画面の記述より優先する）。機能、API、確認ダイアログ、パスワードの非表示、CSRF 対策、サーバー側のコードは変えていない。変更は `webui\public\` のみ（`login.js` は無変更）。外部のフォント・CDN・画像は使わない。

**方針**: 主な役目は「今動いているかを一目で把握し、安全に操作する」こと。強い表現はダッシュボード上部の状態パネルだけに使い、他は白地の1カラム（最大幅 960px）にする。

| 色の役割 | 値 |
|---|---|
| 背景 / 面 / 文字 / 補足文字 | `#f3f5f7` / `#ffffff` / `#18222e` / `#525f6f` |
| 操作（主ボタン、選択中タブ、フォーカス枠） | `#1f5fbf` |
| 稼働中 / 起動・停止の途中 / 停止中 / 状態不明・危険 | `#146c43` / `#8a5300` / `#3d4757` / `#a8231c` |

フォントは PC に入っている Segoe UI、Yu Gothic UI、Meiryo。

**共通**

- ヘッダーの状態バッジ（例「稼働中 2/8人」）、タブ 8 個。幅 640px 以下ではタブを 4 列 2 段にし、表は 1 件ずつの縦並びにする
- 未反映の変更は 1 行に畳んで表示し、開くと一覧と操作が出る。停止中または衝突があるときは一度だけ自動で開く
- 結果の通知は画面上部に重ねて表示する（成功は 8 秒で消える。失敗は閉じるまで残る）
- 内部の名前（INI、RCON、ファイル名、マップ識別子、True/False）は平易な日本語にする。設定のキー名とファイル名は「詳細項目も表示」のときだけ出す。履歴などのフォルダーの絶対パスは表示上 `backups\…` に縮める（記録は変えない）

**ダッシュボード**

```
[未反映の変更が 2 件  次の停止・再起動で反映します]
┌ 状態パネル（状態の色で塗る） ─────────────┐
│ 稼働中                                      │
│ アイランドで 2 人が遊んでいます             │
│ (最大人数ぶんの席。接続人数ぶんを塗る)      │
│ 接続人数 / 稼働時間 / 最後のセーブ / メモリ │
│ [ワールドを保存]  （停止中は [サーバーを起動]）│
└─────────────────────────────┘
予約（あるときだけ） / 直近の操作の結果
再起動と停止（停止中は説明文だけにする）
  再起動: [今すぐ] [5分後] [時刻][この時刻に]
  停止  : [今すぐ] [5分後] [時刻][この時刻に]
サーバーの更新
▶ サーバーとこのPCの詳しい情報（畳む）
▶ サーバーの記録（畳む）
```

**ゲーム設定**: カードの格子をやめ、1 項目 1 行（左に名前・説明・今の値と初期値、右に入力欄）。Game.ini のカテゴリには「反映未確認」の印を付ける。変更があると下端に「N 件を変更中」と「内容を確認して保存」が出る。

**起動・マップ**: マップは名前・セーブの有無・切替ボタンの一覧（識別子はマウスを重ねると出る）。**プレイヤー**: 接続者、メッセージ、管理者、参加許可、BAN、ゲーム内の操作の順。**バックアップ**: 「きっかけ」「内容」を日本語で表示。

**安全面の表示**: すぐに実行される停止・再起動と、BAN・全破棄は赤い枠のボタンにした。今の状態で使えない起動・保存・停止・再起動は隠す（押せる条件そのものは変えていない）。

---

### 0.7 反映までの案内と MOD 検索（2026-12-18、UI/UX 改善の第2弾）

本節は 0.6節より新しい。食い違う場合は本節を優先する。画面名は「ARK:ASA 管理画面」。

**ゲーム設定**

- 既定で全 70 項目を表示し、「よく使う項目だけ表示」で 24 項目（`param_schema.js` の tier 1）に絞る。選定は設計時の判断で、利用実績ではない（画面にも明記）
- 分類への移動ボタンを追加。キー名とファイル名は検索中だけ表示する
- 「読み直す」は通常の操作列から外し、読み込みに失敗したときの「もう一度読み込む」だけにした。タブを開いたときと、反映待ちの件数が変わったときに自動で読み直す（入力中の値は残す）

**変更 → 保存 → 反映**

- ゲーム設定、起動の設定、MOD に手順表示「1 変える、2 内容を確認して保存、3 ゲームに反映」を置く
- 保存の確認ダイアログから反映方法の選択を外し、保存後の案内（次の一手）で選ぶ。稼働中は「今すぐ再起動 / 5分後 / 時刻指定 / あとで」、停止中は「サーバーを起動 / 閉じる」。起動中は「5分後 / 時刻指定 / あとで」。起動・停止・再起動・更新が始まると案内は消える。マップ切替（停止中）、リストの追加と削除の後にも出す
- ここから予約した再起動は、反映待ちがすべて破棄されると自動で取り消す（`POST /api/server/restart` に `fromSettings` を追加。従来の動作を維持するため）
- 未保存の入力はタブを移っても残す。別のタブでは「まだ保存していません」の帯（戻る / 破棄）を出し、ページを閉じる操作とログアウトでは確認する

**MOD**

画面は「導入する MOD」（名前、状態、使う、上へ、下へ、外す）、「MOD を探して追加」、「番号を直接入力して追加」（畳む）の順。追加しただけでは導入されず、保存して次の起動でサーバーがダウンロードする。ダウンロードの成否は画面からは確認できない。

| API | 内容 |
|---|---|
| `GET /api/cf/status` | キーの状態 `unset` / `invalid` / `set` のみ返す |
| `POST /api/cf/search` | `{query, sort, index}`。CurseForge の `GET /v1/mods/search`（`gameId=83374`、20件ずつ、1000件まで）。番号だけの入力は番号で取得 |
| `POST /api/cf/lookup` | `{ids}`。`POST /v1/mods`。一覧の名前表示に使う |

**API キー**: `webui\.env` の `CURSEFORGE_API_KEY=` に利用者が貼る。問い合わせのたびに読むので、再起動は不要。値は展開せず文字どおり読む（`$` を含められる）。前後の空白、引用符、BOM、CRLF、UTF-16 LE に対応。webui は `.env` を書き換えない。キーは配信せず、応答、ログ、履歴にも出さない。外部への通信は `server\curseforge.js` から `https://api.curseforge.com` へのみで、送るのはキー、検索語、MOD 番号だけ。リダイレクトは追わない。動作確認用の環境変数 `CURSEFORGE_API_BASE` は `http://127.0.0.1:ポート` だけを受け付ける。

**確認できたことと未確認（2026-12-18）**

| 項目 | 状況 |
|---|---|
| 認証は `x-api-key`、検索の `pageSize` は最大 50、`index + pageSize` は 10000 まで | 公式 REST 文書で確認 |
| ASA の `gameId` = 83374 | 公開されている複数のツールの記述のみ。実キーでは未確認 |
| 有料 MOD の判別 | 公式 REST 文書に該当項目はない。公式の Unreal SDK 文書には `premiumDetails.isPremium` / `isFreemium` がある。応答に含まれる場合と、分類名に premium を含む場合だけ「有料」として追加不可にし、無ければ「有料かは未確認」と表示する。実際の応答では未確認 |
| 有料 MOD は参加者がそれぞれ購入する | CurseForge サポート記事で確認 |
| サーバー対応、コンソール機対応の判別 | API で判別できる項目を確認できていない。画面では CurseForge のページで確認するよう案内 |
| キーの取得 | サポート記事では申請フォームと Overwolf の審査が必要。コンソールで作ったキーは検索が拒否されるという利用者報告があるが未確認 |
| API 規約 | 取得データの保存・キャッシュは禁止、キーは第三者に渡せない、CurseForge と競合する製品は禁止。このため MOD 名はファイルに保存せず、表示のたびに取得する |

出典: <https://docs.curseforge.com/rest-api/>、<https://docs.curseforge.com/docs/game-integration/unreal/monetization/>、<https://support.curseforge.com/support/solutions/articles/9000207405-curseforge-3rd-party-api-terms-and-conditions>、<https://support.curseforge.com/support/solutions/articles/9000208346-about-the-curseforge-api-and-how-to-apply-for-a-key>、<https://support.curseforge.com/support/solutions/articles/9000235469-ark-premium-mods>、<https://github.com/StriderVR/serverforge/issues/125>

---

## 1. 目的と範囲

### 1.1 目的

- 個人用（友人数名規模、`MAXPLAYERS=8`）の ASA 鯖を、**ブラウザから安全に操作・調整できるようにする**
- Pal 版で慣れた操作感（ログイン → タブ切替 → 差分プレビュー付き保存 → 予約反映 → 履歴）をそのまま ARK でも使えるようにする
- ASA 特有の落とし穴（**稼働中に INI を書き換えても、サーバー終了時に上書きされて消える**こと、起動引数でしか設定できない項目があること、MOD が CurseForge ID 管理であること）を UI と処理フローで吸収する

### 1.2 範囲（やること）

| 区分 | 内容 |
|---|---|
| 稼働状況 | プロセス有無・起動中/稼働中判定・メモリ使用量・接続人数・バージョン・最終セーブ時刻・ログ末尾 |
| サーバー操作 | 起動・安全停止・再起動（予約/即時）・ワールド保存・更新（SteamCMD） |
| 設定編集 | GameUserSettings.ini / Game.ini の主要項目、起動引数（マップ・最大人数・MOD・BattlEye 等） |
| プレイヤー | 接続者一覧、キック、BAN/BAN解除、サーバーチャット/ブロードキャスト、管理者（AllowedCheaterAccountIDs）・参加許可リスト（任意） |
| MOD | CurseForge プロジェクトIDの登録・有効/無効・並び順 |
| マップ | 公式マップの切替（マップごとのセーブは保持） |
| バックアップ | 手動取得・一覧・復元 |
| 履歴 | 設定変更・操作・RCON 実行の記録 |

### 1.3 範囲外

- クラスタ（`-clusterid` によるマップ間転送）、複数インスタンス同時稼働
- インターネットへの公開（既定はローカルのみ。12章）
- MOD 個別の設定項目（MOD ごとに INI セクションが異なるため。Phase 4 以降で「生テキスト編集」で対応検討）
- ゲームポート開放・ファイアウォール設定（server-ops 管轄）
- 定期自動再起動・定期バックアップのタスク登録そのもの（maintenance-scheduler 管轄。webui は連携のみ。11章）

---

## 2. 技術スタックとディレクトリ構成

### 2.1 技術スタック（Pal 版と同一方針）

| レイヤー | 採用 | 理由 |
|---|---|---|
| ランタイム | Node.js 22（実機 `v22.23.5` を確認） | 既存 Pal 版と同じ。追加インストール不要 |
| バックエンド | **Node.js 標準モジュールのみ**（`http`/`fs`/`crypto`/`child_process`/`net`）。npm パッケージ不使用 | Pal 版の制約（npm.ps1 が実行ポリシーで使えない）と同じ条件で確実に動く |
| フロントエンド | 素の HTML + CSS + Vanilla JS（ビルド不要） | Pal 版と同じ。画面構成も Pal 版のタブ UI を踏襲 |
| サーバー操作 | 既存 ARK スクリプト（`start_server.bat` / `scripts\*.ps1`）を `execFile` で呼ぶ | 停止・バックアップ・更新ロジックを二重実装しない |
| RCON | 第一候補: `scripts\rcon.ps1` 呼び出し。第二候補: Node `net` による Source RCON 自前実装（5〜10ms 応答が必要な一覧ポーリング用） | 13.x の未決 U-6 参照 |
| 遅延実行 | Windows タスクスケジューラ（単発タスク）＋ Node 製 CLI `apply_pending.js` | webui プロセスが落ちても予約反映が実行されるようにする（10章） |

### 2.2 ディレクトリ構成（実装フェーズで作成予定）

```
D:\game_server\ark\ascended\
├── start_server.bat / stop_server.bat / update_server.bat   (既存・server-ops 管轄・変更しない)
├── scripts\                     (既存・変更しない)
├── docs\
│   └── 04_admin_webui_design.md (本書)
├── backups\                     (既存。webui のログは backups\webui_log\ に置く)
│   └── webui_log\               change_*.json / op_*.json / rcon_YYYYMMDD.log / access_denied_*.json
└── webui\                       ★本アプリ
    ├── start_webui.bat          node server\server.js を起動
    ├── config\
    │   ├── webui_auth.json      管理画面パスワード（scrypt ハッシュ。Pal とは別）
    │   ├── webui_allowed_ips.json  IP 許可リスト（既定: ループバックのみ）
    │   ├── launch_profile.json  起動引数の管理値（マップ・最大人数・MOD・BattlEye 等。5.3節）
    │   └── mods.json            MOD 一覧（ID・メモ名・有効/無効・順序）
    ├── data\
    │   ├── pending_changes.json 稼働中に保存された「未反映の変更」（10章）
    │   └── ops.lock             排他ロック（11章）
    ├── server\
    │   ├── server.js            HTTP サーバー・ルーティング
    │   ├── auth.js              Pal 版をほぼそのまま流用
    │   ├── ip_allowlist.js      Pal 版を流用（既定値のみ変更）
    │   ├── ini_doc.js           ★新規: 標準 INI（セクション付き）のロスレス読み書き
    │   ├── param_schema.js      ★新規: ARK 用パラメータ定義（5章）
    │   ├── value_codec.js       Pal 版を流用（bool 表記・float 表記を ARK 向けに調整）
    │   ├── pending_store.js     ★新規: 未反映変更の保存・適用
    │   ├── server_control.js    ★新規: 起動/停止/状態（既存 ARK スクリプト呼び出し）
    │   ├── rcon_client.js       ★新規: RCON（rcon.ps1 呼び出し or net 実装）
    │   ├── players.js           ★新規: ListPlayers パース・キック/BAN
    │   ├── mods.js / maps.js / backups.js  ★新規
    │   ├── scheduler.js         Pal 版 restart_scheduler.js を簡略化して流用
    │   ├── scheduled_task_helper.ps1  Pal 版を複製（タスク名のみ ARK 用）
    │   ├── ark_status.ps1       ★新規: common.ps1 を dot-source して状態を JSON 出力
    │   ├── change_log.js        Pal 版を流用（保存先・種別を変更）
    │   └── cli\apply_pending.js ★新規: タスクスケジューラから呼ばれる反映処理本体
    └── public\
        ├── index.html / app.js / style.css / login.html
```

`server\`・`docs\`・`backups\` など既存の標準構成とは衝突しない（`webui\` 配下に閉じる。ログのみ `backups\webui_log\`）。

---

## 3. 画面一覧とワイヤーフレーム

本章は初版の設計。現在の画面は 0.6節を参照。

### 3.1 画面一覧（サイトマップ）

| # | 画面 / タブ | 概要 | 実装 Phase |
|---|---|---|---|
| S0 | ログイン / 初期パスワード設定 | Pal 版と同じ | 1 |
| S1 | ダッシュボード | 稼働状況・操作ボタン・未反映変更バナー・同居中の Pal 鯖メモリ（参照のみ） | 1 |
| S2 | ゲーム設定 | GameUserSettings.ini / Game.ini の項目をカテゴリ別カードで編集 | 2 |
| S3 | 起動設定 | マップ・最大人数・BattlEye・プラットフォーム等（起動引数） | 3 |
| S4 | MOD | CurseForge ID の登録・並び替え・有効/無効 | 3 |
| S5 | プレイヤー | 接続者一覧・キック/BAN・チャット送信・管理者/BAN リスト | 2 |
| S6 | バックアップ | 一覧・手動取得・復元 | 2 |
| S7 | 履歴 | 設定変更・操作・RCON 実行のログ | 1（設定分は 2） |
| S8 | 管理 | アクセス許可 IP、パスワード変更、webui 情報 | 1 |

### 3.2 共通レイアウト

```
┌──────────────────────────────────────────────────────────────────────┐
│ ARK:ASA 管理画面   [● 稼働中 TheIsland_WP 3/8人]          [ログアウト] │
├──────────────────────────────────────────────────────────────────────┤
│ ⚠ 未反映の変更が 4 件あります（サーバー稼働中のため保留中）           │
│    予定: 21:35 に安全停止→反映→起動   [今すぐ反映] [予約変更] [破棄]  │
├──────────────────────────────────────────────────────────────────────┤
│ [ダッシュボード][ゲーム設定][起動設定][MOD][プレイヤー][バックアップ] │
│ [履歴][管理]                                                         │
├──────────────────────────────────────────────────────────────────────┤
│  （各タブの内容）                                                     │
└──────────────────────────────────────────────────────────────────────┘
```

- 上部ステータスチップは全タブ共通で 15 秒間隔ポーリング
- 未反映変更バナーは pending が 1 件以上ある間だけ表示（10章）
- 操作中ロック（11章）中は、全タブの破壊的ボタンを無効化し「◯◯を実行中（開始 21:30、経過 2分）」を表示

### 3.3 S1 ダッシュボード

```
┌ サーバー状態 ───────────────────────────┐ ┌ 操作 ───────────────────────┐
│ 状態      : ● 稼働中（RCON 応答あり）      │ │ [起動]   (停止中のみ有効)    │
│ マップ    : TheIsland_WP                   │ │ [安全停止…] [再起動…]        │
│ 接続人数  : 3 / 8                          │ │ [ワールド保存] (稼働中のみ)  │
│ 稼働時間  : 5時間12分                      │ │ [更新を確認] [更新を適用…]   │
│ メモリ    : 11.2 GB（ArkAscendedServer）   │ │ [今すぐバックアップ]         │
│ ビルドID  : 12345678（更新あり: 12349999） │ └──────────────────────────────┘
│ 最終セーブ: 21:15（6分前）                 │ ┌ 予約 ───────────────────────┐
│ MOD       : 2 件有効                       │ │ 再起動予約: 22:00  [取消]    │
└────────────────────────────────────────────┘ │ 15分前/5分前にゲーム内通知   │
┌ PC全体（参照のみ）─────────────────────┐ └──────────────────────────────┘
│ 物理メモリ: 24.1 / 31.9 GB 使用           │
│ Pal鯖     : 稼働中 6.8 GB（操作不可）     │
│ ⚠ 空きが 4GB を下回っています             │
└────────────────────────────────────────────┘
┌ サーバーログ末尾（ShooterGame.log、直近50行、自動更新）──────────┐
│ ...                                                               │
└───────────────────────────────────────────────────────────────────┘
```

### 3.4 S2 ゲーム設定（Pal 版のパラメータカードを踏襲）

```
[検索: ________]  [ファイル: すべて▼ GameUserSettings / Game.ini]  [変更のみ表示 □]

── 成長・経験値 ───────────────────────────────────────────────
┌──────────────────────────────────────────────────────────────┐
│ 経験値倍率  XPMultiplier   [GameUserSettings.ini]              │
│ 現在値 1.0 / 既定 1.0       入力: [ 2.0   ]  ← 変更あり(黄色) │
│ 説明: プレイヤー・トライブ・テイム生物が得る経験値の倍率      │
│ 影響例: 2.0 → レベルアップに必要な行動量がおよそ半分          │
│ 推奨範囲 0.5〜10（範囲外は警告。上限 100）    [既定に戻す]    │
└──────────────────────────────────────────────────────────────┘
...
                         [差分を確認して保存]
```

保存ボタン → 差分プレビューダイアログ:

```
┌ 保存内容の確認 ─────────────────────────────────────┐
│ GameUserSettings.ini [ServerSettings]                  │
│   XPMultiplier         1.0 → 2.0                       │
│   TamingSpeedMultiplier 1.0 → 3.0                      │
│ Game.ini [/Script/ShooterGame.ShooterGameMode]         │
│   EggHatchSpeedMultiplier 1.0 → 10.0                   │
│                                                         │
│ サーバーは稼働中です。INI は今は書き換えず「未反映の   │
│ 変更」として保存します。反映方法を選んでください:      │
│  ( ) 5分後に安全停止→反映→起動（15/5分前通知なし）    │
│  (●) 時刻指定: [22:00] （15分前・5分前にゲーム内通知） │
│  ( ) 予約しない（次回の停止・再起動時に反映）          │
│                         [キャンセル] [保存する]        │
└─────────────────────────────────────────────────────────┘
```

停止中の場合は「バックアップを取得して直ちに INI に書き込みます」と表示し、反映方法の選択は出さない。

### 3.5 S3 起動設定

```
┌ 起動設定（起動引数。反映には再起動が必要）───────────────┐
│ マップ       : [TheIsland_WP ▼]  → 切替は8章の専用フロー   │
│ 最大人数     : [ 8 ]  (-WinLiveMaxPlayers)                  │
│ BattlEye     : (●) 有効  ( ) 無効 (-NoBattlEye)             │
│ 参加可能機種 : [すべて(指定なし) ▼]  (-ServerPlatform)      │
│ アイドルキック: □ 有効 (-EnableIdlePlayerKick)              │
│ 参加許可制   : □ 有効 (-exclusivejoin)                      │
│ ゲームポート : 7777（参照のみ。変更は server-ops）          │
│ 生成される起動コマンド（プレビュー）:                        │
│  TheIsland_WP?listen -port=7777 -WinLiveMaxPlayers=8 ...    │
│                                 [差分を確認して保存]         │
└─────────────────────────────────────────────────────────────┘
```

### 3.6 S4 MOD

```
┌ MOD（CurseForge プロジェクトID）──────────────────────────────┐
│ 順 │ 有効 │ ID       │ メモ名            │ 操作                │
│ 1  │ [✓]  │ 928xxx   │ Structures Plus   │ [↑][↓][削除]        │
│ 2  │ [ ]  │ 931xxx   │ Awesome Spyglass  │ [↑][↓][削除]        │
│ 追加: ID [______] メモ名 [__________] [追加]                    │
│ ※左（上）ほど優先。無効化・削除で MOD 由来の建造物/生物が       │
│   消える場合があります。保存時に自動バックアップを取得します。 │
│ 生成: -mods=928xxx                     [差分を確認して保存]     │
└──────────────────────────────────────────────────────────────────┘
```

### 3.7 S5 プレイヤー

```
┌ 接続中（ListPlayers、30秒ごと更新）─────────────────────────┐
│ # │ 名前      │ EOS ID（32桁）                  │ 操作           │
│ 0 │ Taro      │ 0002a1b2c3...                   │ [キック][BAN]  │
└───────────────────────────────────────────────────────────────┘
┌ メッセージ送信 ────────────────────────────────────────────┐
│ 種別: (●) チャット(ServerChat) ( ) 画面中央(Broadcast)      │
│ 本文: [______________________________] [送信]                │
└───────────────────────────────────────────────────────────────┘
┌ BAN 済み / 管理者 / 参加許可リスト ─────────────────────────┐
│ （EOS ID 一覧、追加・削除。Phase 3）                           │
└───────────────────────────────────────────────────────────────┘
┌ RCON コマンド（上級者向け・許可リスト方式）─────────────────┐
│ [SetTimeOfDay ▼] 引数 [06 00]  [実行]   結果: ...             │
└───────────────────────────────────────────────────────────────┘
```

### 3.8 S6 バックアップ

```
┌ バックアップ一覧（backups\）──────────────────────────────────┐
│ 日時             │ タグ        │ 内容                 │ サイズ │ 操作   │
│ 2026-12-17 21:00 │ manual      │ SavedArks/Config     │ 412MB │ [復元…]│
│ 2026-12-17 06:00 │ webui_apply │ SavedArks/Config     │ 410MB │ [復元…]│
│ 2026-12-16 03:00 │ preupdate   │ SavedArks/Config     │ 405MB │ [復元…]│
│ [今すぐバックアップ（タグ: manual）]                              │
└───────────────────────────────────────────────────────────────────┘
```

---

## 4. 稼働状況・起動停止・更新・ワールド保存

### 4.1 状態判定（`GET /api/server/status`）

`webui\server\ark_status.ps1`（新規）で `scripts\common.ps1` を dot-source し、次を JSON で出力する（common.ps1 は変更しない）。

| 状態 | 判定条件 |
|---|---|
| `stopped` | `Get-ArkProcess` が 0 件 |
| `starting` | プロセスあり、かつ RCON 未応答（起動直後はワールド読込で数分 RCON に繋がらない） |
| `running` | プロセスあり、かつ RCON `ListPlayers` に応答 |
| `stopping` | webui 発の停止処理実行中（ops.lock 保持中） |
| `unknown` | 状態取得スクリプト失敗 |

補助情報:
- メモリ: `ArkAscendedServer.exe` の WorkingSet64
- ビルドID: `server\steamapps\appmanifest_2430930.acf` の `buildid`
- 最終セーブ: `ShooterGame\Saved\SavedArks\<MAP>\<MAP>.ark` の更新時刻（パスは準確認。実機で確認）
- 起動完了の補助判定: `ShooterGame\Saved\Logs\ShooterGame.log` に start_server.bat が案内する `advertising for join` 行が出たか（文言は実機で確認）
- 稼働状態の取得は高コスト（PowerShell 起動）なので、Node 側で 10 秒キャッシュする

### 4.2 起動（`POST /api/server/start`）

1. ops.lock を取得（取れなければ 409）
2. `stopped` であることを確認
3. 起動引数の管理方式（5.3節、未決 U-1）に従い `start_server.bat` を絶対パスで起動（Pal 版 server.js の教訓どおり `cmd.exe /c` には絶対パスを渡す）。終了コード 1 は「既に稼働中／未インストール／INI なし」として表示
4. 30 秒後にプロセス存在を確認 → `starting`。その後は状態ポーリングで `running` 化を待つ（ロックはプロセス確認後に解放）

### 4.3 安全停止（`POST /api/server/stop`）

- `scripts\stop_server.ps1`（SaveWorld → `World Saved` 確認 → DoExit → 終了待ち 180 秒）を呼ぶだけ
- 遅延停止（5分後・時刻指定）は 10.4節のタスクで実行し、15分前/5分前に通知
- **強制終了（プロセス kill）は Phase 1〜3 では提供しない**。stop_server.ps1 が失敗した場合は画面に理由を出し、手動対応を促す（未決 U-7）

### 4.4 再起動

- 「安全停止 → 未反映変更があれば反映 → 起動」を `cli\apply_pending.js` が一括で行う（10章と同じ処理経路を使い、処理の重複実装を避ける）

### 4.5 ワールド保存（`POST /api/world/save`）

- RCON `SaveWorld` を送信し、応答に `World Saved` を含むか確認（stop_server.ps1 と同じ判定）
- 連打防止: 60 秒以内の再実行は 429

### 4.6 更新（`POST /api/update/check`、`POST /api/update/apply`）

- 確認: `appmanifest` の buildid と SteamCMD `+app_info_print 2430930` の public ブランチ buildid を比較（Pal 版 `auto_update_check.ps1` と同じ考え方。ARK 用の確認スクリプトは maintenance-scheduler / server-ops と分担を相談。未決 U-8）
- 適用（非同期・ステータスポーリング。Pal 版 `update_manager.js` の方式を流用）:
  1. ops.lock 取得 → 稼働中なら通知（任意）→ `stop_server.ps1`
  2. `update_server.bat`（内部で `backup.ps1 -Tag preupdate` → SteamCMD）
  3. 成功したら未反映変更を適用（10.3節の手順 4〜6）→ `start_server.bat`
  4. 失敗時は起動せず停止のまま報告（壊れた状態で起動しない）
- MOD は `-mods` 指定時にサーバー起動時に自動更新される（確認済: ark.wiki.gg）。よって MOD 更新は「再起動」で行われる

---

## 5. 設定項目

### 5.0 共通方針

- ファイルパス: `server\ShooterGame\Saved\Config\WindowsServer\GameUserSettings.ini` / `Game.ini`（確認済: ark.wiki.gg）
- 下表の「入力範囲」は**本アプリのバリデーション方針（設計上の安全柵）であり、ゲーム側の仕様上限ではない**。推奨範囲外は警告のみ、上限超過は拒否
- 「影響例」は wiki の定義（倍率の向き）から導いた説明。体感値の保証ではない
- 書き込みは**スキーマに定義したキーのみ**許可（Pal 版 10章と同じ、クライアント改ざん対策）。スキーマ外のキー・重複キー・コメントは原文のまま温存
- Pal 版と同様に Tier を分ける: **Tier 1 = 通常表示**、**Tier 2 = 詳細（折りたたみ）**、**Tier 3 = 参照専用**

### 5.1 GameUserSettings.ini `[ServerSettings]`（既定値・説明は ark.wiki.gg、ASA 対応マーク付きのものを採用）

| キー | 日本語表示名 | 型 | 既定 | 入力範囲（推奨/上限） | 変更時の影響例 | Tier |
|---|---|---|---|---|---|---|
| XPMultiplier | 経験値倍率 | float | 1.0 | 0.1〜 / 推奨〜10 / 上限100 | 2.0 で経験値獲得が2倍、レベル上げが速くなる | 1 |
| TamingSpeedMultiplier | テイム速度倍率 | float | 1.0 | 0.1〜 / 推奨〜20 / 上限100 | 5.0 でテイム時間がおよそ1/5 | 1 |
| HarvestAmountMultiplier | 採取量倍率 | float | 1.0 | 0.1〜 / 推奨〜10 / 上限50 | 3.0 で1回の採取で得る素材が約3倍 | 1 |
| HarvestHealthMultiplier | 採取対象の耐久倍率 | float | 1.0 | 0.1〜 / 推奨〜5 / 上限20 | 上げると木や岩が壊れにくくなり、1本から取れる総量が増える | 2 |
| DifficultyOffset | 難易度オフセット | float | 1.0（wiki 記載。init_config.ps1 も 1.0 を設定） | 0.01〜1.0 | 野生生物レベル帯と落下物品質に影響 | 1 |
| OverrideOfficialDifficulty | 公式難易度の上書き | float | 0.0（無効） | 0.0 / 1.0〜10.0 | 5.0 にすると公式鯖相当の難易度（野生最大Lv150 とされる。**準確認**） | 1 |
| DayCycleSpeedScale | 昼夜サイクル速度 | float | 1.0 | 0.05〜 / 上限10 | 0.5 で1日の長さが約2倍 | 1 |
| DayTimeSpeedScale | 昼の進行速度 | float | 1.0 | 0.05〜 / 上限10 | 下げると昼が長くなる | 2 |
| NightTimeSpeedScale | 夜の進行速度 | float | 1.0 | 0.05〜 / 上限10 | 下げると夜が長くなる（上げると夜が短い） | 2 |
| PlayerCharacterFoodDrainMultiplier | 空腹の減少倍率 | float | 1.0 | 0.0〜 / 上限10 | 0.5 で食料消費が半分 | 1 |
| PlayerCharacterWaterDrainMultiplier | 水分の減少倍率 | float | 1.0 | 0.0〜 / 上限10 | 0.5 で水分消費が半分 | 1 |
| PlayerCharacterStaminaDrainMultiplier | スタミナ消費倍率 | float | 1.0 | 0.0〜 / 上限10 | 下げると走れる距離が伸びる | 2 |
| PlayerDamageMultiplier | プレイヤー与ダメージ倍率 | float | 1.0 | 0.1〜 / 上限10 | 上げると近接・武器での攻撃が強くなる | 2 |
| PlayerResistanceMultiplier | プレイヤー被ダメージ倍率 | float | 1.0 | 0.1〜 / 上限10 | **値が大きいほど受けるダメージが増える**（0.5 で被ダメ半減） | 2 |
| DinoDamageMultiplier | 野生生物の与ダメージ倍率 | float | 1.0 | 0.1〜 / 上限10 | 上げると野生生物が手強くなる | 2 |
| DinoResistanceMultiplier | 野生生物の被ダメージ倍率 | float | 1.0 | 0.1〜 / 上限10 | 値が大きいほど野生生物が受けるダメージが増える | 2 |
| DinoCountMultiplier | 野生生物の出現数倍率 | float | 1.0 | 0.1〜 / 推奨〜1.5 / **上限3（鯖負荷）** | 上げると生物が増え、メモリ・CPU 負荷も増える | 2 |
| StructureResistanceMultiplier | 建造物の被ダメージ倍率 | float | 1.0 | 0.1〜 / 上限10 | 値が大きいほど建造物が壊れやすい | 2 |
| ResourcesRespawnPeriodMultiplier | 資源の再出現間隔倍率 | float | 1.0 | 0.1〜 / 上限10 | **値が小さいほど**資源の再生が早い | 1 |
| ItemStackSizeMultiplier | アイテムスタック数倍率 | float | 1.0 | 1.0〜 / 上限100 | 10 で1スタックあたりの数が10倍 | 1 |
| AutoSavePeriodMinutes | 自動セーブ間隔（分） | float | 15.0 | 5〜60 | 短くするとロールバック幅が減るが、セーブ時の一瞬の停止が増える。0 は常時セーブになるため入力禁止 | 1 |
| serverPVE | PvE モード | bool | False | — | True で PvP 無効 | 1 |
| AllowThirdPersonPlayer | 三人称視点を許可 | bool | True | — | False で一人称固定 | 1 |
| ServerCrosshair | 照準を表示 | bool | True | — | False で照準非表示 | 1 |
| ShowMapPlayerLocation | 地図に自分の位置を表示 | bool | True | — | False で地図上に現在地が出ない | 1 |
| ShowFloatingDamageText | ダメージ数値の表示 | bool | False | — | True で RPG 風のダメージ数値が出る | 2 |
| AllowFlyerCarryPvE | PvE で飛行生物による掴み上げ | bool | False | — | True で PvE でも野生生物を運べる | 2 |
| AllowCaveBuildingPvE | PvE で洞窟内建築を許可 | bool | False | — | True で洞窟内に拠点を作れる | 2 |
| AllowFlyingStaminaRecovery | 飛行生物上でのスタミナ回復 | bool | False | — | True で騎乗中もプレイヤーのスタミナが回復 | 2 |
| DisableStructureDecayPvE | 建造物の自然崩壊を無効化 | bool | False | — | True で放置しても拠点が消えない（個人鯖では True 推奨候補） | 1 |
| PvEStructureDecayPeriodMultiplier | 建造物の崩壊期間倍率 | float | 1.0 | 0.1〜 / 上限100 | 上げると崩壊までの期間が延びる | 2 |
| ClampResourceHarvestDamage | テイム生物の採取ダメージ制限 | bool | False | — | True で資源の残り耐久に応じて制限 | 2 |
| MaxTamedDinos | テイム数の全体上限 | float | 5000.0 | 100〜 / **上限5000（鯖負荷）** | 下げると鯖全体のテイム総数が制限される | 2 |
| MaxPersonalTamedDinos | トライブ毎のテイム上限 | int | 0（無効） | 0〜500 | 0 は無制限 | 2 |
| ServerHardcore | ハードコア | bool | False | — | **True で死亡時にキャラがLv1に戻る**（確認ダイアログ必須） | 2 |
| DontAlwaysNotifyPlayerJoined | 参加通知を出さない | bool | False | — | True で参加時の通知が出ない | 2 |
| KickIdlePlayersPeriod | 放置キックまでの秒数 | float | 3600.0 | 300〜86400 | 起動引数 `-EnableIdlePlayerKick` 有効時のみ意味を持つ（UI で連動表示） | 2 |
| ServerPassword | 参加パスワード | string | なし | 0〜32 文字、英数字推奨 | 変更すると全員に新パスワードの共有が必要。表示はマスク、変更は再入力確認 | 2 |
| ServerAdminPassword | 管理者/RCON パスワード | string | なし | — | **参照専用（Tier 3）**。webui の RCON が使用するため webui からは変更しない | 3 |
| RCONEnabled / RCONPort | RCON 有効化 / ポート | bool / int | False / 27020 | — | **参照専用**。False だと webui のプレイヤー機能・安全停止が使えない旨を表示 | 3 |
| RCONServerGameLogBuffer | RCON ゲームログ行数 | float | 600.0 | — | 参照専用 | 3 |

GameUserSettings.ini `[SessionSettings]`:

| キー | 日本語表示名 | 型 | 既定 | 入力範囲 | 影響例 | Tier |
|---|---|---|---|---|---|---|
| SessionName | サーバー名 | string | `ARK #123456` | 1〜63 文字 | サーバー一覧での表示名。日本語表示の可否は**未確認**（入力時に警告） | 1 |
| Port | ゲームポート | int | 7777 | — | **参照専用**。ASA は `-port=` 起動引数が必要（確認済: ark.wiki.gg Dedicated server setup） | 3 |

`[/Script/Engine.GameSession] MaxPlayers` は ASA 非対応（`-WinLiveMaxPlayers` を使う。確認済）。webui では編集対象にしない。

### 5.2 Game.ini `[/Script/ShooterGame.ShooterGameMode]`

注: wiki 抜粋ではセクション見出し自体は確認できなかった。セクション名は ASE 以来の通例（**準確認**）であり、実装時に実機で Game.ini が反映されることを確認する。Game.ini はサーバーが初期生成しない場合があり、ファイル/セクションが無ければ webui が作成する（作成前にもバックアップを取る）。

| キー | 日本語表示名 | 型 | 既定 | 入力範囲（推奨/上限） | 影響例 | Tier |
|---|---|---|---|---|---|---|
| bUseSingleplayerSettings | シングルプレイ向け調整 | bool | False | — | True で少人数向けのバランスに自動調整（小規模鯖向け） | 1 |
| MatingIntervalMultiplier | 交配の待ち時間倍率 | float | 1.0 | 0.001〜 / 上限10 | **小さいほど**次の交配まで早い | 1 |
| MatingSpeedMultiplier | 交配完了速度倍率 | float | 1.0 | 0.1〜 / 上限100 | 上げると交配が早く終わる | 2 |
| EggHatchSpeedMultiplier | 卵の孵化速度倍率 | float | 1.0 | 0.1〜 / 上限100 | 10 で孵化時間が約1/10 | 1 |
| LayEggIntervalMultiplier | 産卵間隔倍率 | float | 1.0 | 0.1〜 / 上限10 | **大きいほど**産卵間隔が長い | 2 |
| BabyMatureSpeedMultiplier | 幼体の成長速度倍率 | float | 1.0 | 0.1〜 / 上限100 | 10 で成体までの時間が約1/10 | 1 |
| BabyCuddleIntervalMultiplier | 刷り込み世話の間隔倍率 | float | 1.0 | 0.01〜 / 上限10 | wiki 記載上「大きいほど世話の頻度が上がる」。直感と逆の可能性があるため**挙動は実機確認**。成長速度と併せて調整が必要 | 2 |
| BabyImprintAmountMultiplier | 1回の刷り込み量倍率 | float | 1.0 | 0.1〜 / 上限100 | 上げると少ない世話回数で刷り込み100%に届く | 2 |
| BabyImprintingStatScaleMultiplier | 刷り込みによる能力補正倍率 | float | 1.0 | 0.0〜 / 上限10 | 0 で刷り込みの能力ボーナス無効 | 2 |
| BabyFoodConsumptionSpeedMultiplier | 幼体の食料消費倍率 | float | 1.0 | 0.0〜 / 上限10 | 下げると餌やりの手間が減る | 2 |
| CropGrowthSpeedMultiplier | 作物の成長速度倍率 | float | 1.0 | 0.1〜 / 上限100 | 上げると菜園の収穫が早い | 1 |
| GlobalSpoilingTimeMultiplier | 腐敗時間倍率 | float | 1.0 | 0.1〜 / 上限100 | 上げると食料が腐りにくい | 1 |
| GlobalItemDecompositionTimeMultiplier | 落としたアイテムの消滅時間倍率 | float | 1.0 | 0.1〜 / 上限100 | 上げるとデスポーチ等が長く残る（多すぎると負荷要因） | 2 |
| GlobalCorpseDecompositionTimeMultiplier | 死体の消滅時間倍率 | float | 1.0 | 0.1〜 / 上限100 | 上げると死体が長く残る | 2 |
| bAllowUnlimitedRespecs | 再振り分け無制限 | bool | False | — | True でマインドワイプの24時間制限なし | 1 |
| bAllowSpeedLeveling | 移動速度のレベル振りを許可 | bool | False | — | True でプレイヤー・地上生物が移動速度に振れる | 2 |
| bAllowFlyerSpeedLeveling | 飛行生物の移動速度振りを許可 | bool | False | — | ASA では bAllowSpeedLeveling=True も必要（確認済）。UI で連動警告 | 2 |
| bDisableStructurePlacementCollision | 建造物の地形めり込み許可 | bool | False | — | True で地形にめり込ませて建築可能 | 2 |
| PlayerHarvestingDamageMultiplier | プレイヤー採取ダメージ倍率 | float | 1.0 | 0.1〜 / 上限20 | 上げると素手・道具で早く採取できる | 2 |
| DinoHarvestingDamageMultiplier | テイム生物の採取ダメージ倍率 | float | **3.2** | 0.1〜 / 上限50 | 上げると生物での採取が速い | 2 |
| CraftXPMultiplier / KillXPMultiplier / HarvestXPMultiplier / GenericXPMultiplier / SpecialXPMultiplier | 行動別経験値倍率（製作/討伐/採取/時間経過/特殊） | float | 1.0 | 0.0〜 / 上限100 | XPMultiplier と掛け合わせで効く（掛け合わせ方は**未確認**） | 2 |
| CraftingSkillBonusMultiplier | 製作スキル効果倍率 | float | 1.0 | 0.1〜 / 上限10 | 製作スキル振りの効果が増減 | 2 |
| SupplyCrateLootQualityMultiplier | 補給物資の品質倍率 | float | 1.0 | 1.0〜5.0 | 上げると良い品質が出やすい（wiki 記載の範囲） | 2 |
| FishingLootQualityMultiplier | 釣りの品質倍率 | float | 1.0 | 1.0〜5.0 | 同上 | 2 |
| ResourceNoReplenishRadiusPlayers | 資源が再生しない範囲（プレイヤー周辺） | float | 1.0 | 0.0〜 / 上限10 | 下げると拠点の近くでも資源が再生しやすい | 2 |
| OverrideMaxExperiencePointsPlayer / Dino | 最大経験値の上書き | int | なし（未設定） | 空 or 1〜 | 誤設定で最大レベルが変わる。Tier 2 + 確認ダイアログ | 2 |

`PerLevelStatsMultiplier_*`・`ConfigOverride*`（同じキーが複数行並ぶ配列型）は Phase 4 以降で「生テキスト編集（構文チェック付き）」として扱う（初期は参照専用表示）。

### 5.3 起動引数（コマンドラインでしか指定できないもの）

| 引数 | 日本語表示名 | 現在値（start_server.bat） | 入力範囲 | 影響例 | 確度 |
|---|---|---|---|---|---|
| マップ（先頭の `<Map>?listen`） | マップ | `TheIsland_WP` | 8章の許可リスト | 別マップのワールドで起動 | 確認済 |
| `-port=` | ゲームポート | 7777 | 参照専用 | ASA は `?Port=` ではなくこちらが必要 | 確認済 |
| `-WinLiveMaxPlayers=` | 最大人数 | 8 | 1〜20（個人鯖向けの上限） | 増やすとメモリ使用量も増える。ASA ではこれが MaxPlayers の代わり（既定70） | 確認済 |
| `-NoBattlEye` | BattlEye 無効 | 未指定（有効） | 有効/無効 | 無効にすると BattlEye 未導入クライアントも参加可能になる一方、チート対策が弱まる | 確認済（オプションの存在） |
| `-ServerPlatform=` | 参加可能機種 | 未指定（全機種） | PC / PS5 / XSX / WINGDK / ALL | PC に絞るとコンソール勢は参加不可。wiki 上「Wildcard 非公式ドキュメント」扱い | 準確認 |
| `-mods=` | MOD | 未指定 | 7章 | 起動時に CurseForge から自動ダウンロード・更新 | 確認済 |
| `-EnableIdlePlayerKick` | 放置キック | 未指定 | 有効/無効 | KickIdlePlayersPeriod と連動 | 確認済（存在） |
| `-exclusivejoin` | 参加許可制 | 未指定 | 有効/無効 | 許可リストにある EOS ID のみ参加可（6.4節） | 準確認 |
| `-servergamelog` `-log` | ログ出力 | 指定あり | 参照専用 | — | — |

**起動引数の管理方式（未決 U-1）**: 現在の起動引数は server-ops 管轄の `start_server.bat` 内に直書きされている。webui から変更するには次のいずれかが必要。

- **案A（推奨）**: server-ops に `start_server.bat` を「`webui\config\launch_overrides.cmd` が存在すれば `call` して MAP / MAXPLAYERS / BATTLEYE_OPT / MODS_OPT / EXTRA_OPT を上書きする」形に1回だけ改修してもらう。webui はその .cmd（値は検証済みの英数字・カンマのみ）だけを書く。手動起動・他の自動化経由でも同じ引数で起動される
- 案B: webui が `start_server.bat` を一切使わず、自前で `ArkAscendedServer.exe` を起動する。→ 手動起動と webui 起動で引数がずれるため非推奨
- 案C: Phase 1〜2 では起動引数を**参照表示のみ**とし、変更は server-ops への依頼で行う

なお、`?SessionName=` 等の「?」追記構文は INI 値より優先され、終了時に INI に書き戻される可能性がある（**未確認**）。値の出所を一本化するため、**INI で設定できる項目は起動引数に書かない**方針とする。

### 5.4 INI 読み書きの実装方針（`ini_doc.js`、新規）

Pal の `OptionSettings=(...)` 単一行形式とは異なり、ARK は**一般的なセクション付き INI**（ただし Game.ini は同一キーの複数行あり）。

- 行単位でパースし、各行を `{type: section|kv|comment|blank|other, raw}` として保持。書き戻し時は変更対象の kv 行だけ `Key=Value` を差し替え、それ以外は**バイト同一で温存**
- 対象キーが無い場合はセクション末尾に追記、セクションも無ければファイル末尾に追加
- 同一セクション内で同一キーが複数行ある場合、スキーマ上「単一値」のキーは**編集を拒否**して警告（意図しない重複の片側だけ直す事故を防ぐ）
- 文字コード: BOM を検出（UTF-8 BOM / UTF-16LE BOM / なし）し、**読み込み時のエンコーディングと改行コードを保持して書き戻す**。init_config.ps1 は ASCII で生成しているが、サーバーが終了時に書き戻す際のエンコーディングは**未確認**のため自動判定必須
- bool 表記: 既存値の大文字小文字（`True`/`true`）を保持。新規追加時は `True`/`False`
- float 表記: `1.0` のように小数点を必ず付けて書く（init_config.ps1 と揃える）
- 書き込み: バックアップ → 一時ファイル → rename（Pal 版 `ini_store.js` と同じアトミック方式）

---

## 6. プレイヤー管理と RCON

### 6.1 RCON 接続

- 接続先 `127.0.0.1:<RCONPort>`、パスワードは GameUserSettings.ini の ServerAdminPassword（common.ps1 と同じ取得方法）。webui の画面・API レスポンスにはパスワードを一切出さない
- RCON が無効/未応答時は、プレイヤー関連・ワールド保存・安全停止の各ボタンを無効化し理由を表示

### 6.2 使用する RCON コマンド（webui が自動で使うもの）

| 用途 | コマンド | 引数 | 確度 |
|---|---|---|---|
| 接続者一覧 | `ListPlayers` | なし。応答は「番号. 名前, ID」形式の行（ID が EOS ID であることは**準確認**） | 確認済（コマンド） |
| キック | `KickPlayer <ID>` | wiki は `<SteamID>` 表記。ASA では EOS ID を渡すとする資料が多いが**未確認**。実装時に実機検証 | 準確認 |
| BAN / 解除 | `BanPlayer <ID>` / `UnbanPlayer <ID>` | 同上 | 準確認 |
| 全体メッセージ | `ServerChat <本文>` / `Broadcast <本文>` | 文字列 | 確認済 |
| 個別メッセージ | `ServerChatTo "<EOS ID>" <本文>` | EOS ID はダブルクォート囲み（ASA） | 確認済 |
| チャット取得 | `GetChat` | なし | 確認済 |
| ワールド保存 | `SaveWorld` | 応答 `World Saved`（stop_server.ps1 が使用中） | 確認済 |
| 終了 | `DoExit` | stop_server.ps1 経由でのみ使用。webui から直接は送らない | 確認済 |

### 6.3 任意コマンド実行（上級者向け）

- **自由入力は提供しない**。許可リスト方式（`SetTimeOfDay` `DestroyWildDinos` `GetChat` `ListPlayers` 等）でコマンド名をプルダウン選択、引数は型ごとに検証
- `DestroyWildDinos`（野生生物の再出現リセット）は確認ダイアログ必須（コマンド自体は ASE 以来の定番だが ASA での挙動は**未確認**）
- 実行内容・結果は `backups\webui_log\rcon_YYYYMMDD.log` に記録

### 6.4 リストファイル（Phase 3）

| 機能 | ファイル | 場所 | 確度 |
|---|---|---|---|
| 管理者（チート権限） | `AllowedCheaterAccountIDs.txt`（1行1 EOS ID） | `ShooterGame\Saved\` | 準確認 |
| 参加許可（`-exclusivejoin` 時） | `PlayersExclusiveJoinList.txt` | `ShooterGame\Binaries\Win64\` とする資料と `Saved\` とする資料があり**未確認** | 未確認 |
| BAN 一覧 | RCON の BanPlayer で管理。ファイル形式・場所は**未確認** | — | 未確認 |

いずれも書き換え前にバックアップ。EOS ID は 32 文字英数字として検証。反映には再起動が必要とされる（準確認）ため、変更は 10章の pending 機構に載せる。なお、プレイヤー管理の運用方針（誰を管理者にするか等）は user-manager / cheater-manager 管轄で、webui は道具のみ提供する。

### 6.5 日本語メッセージ

- Pal の RCON は日本語が化ける（Pal 公式）が、ASA の RCON での日本語可否は**未確認**（調査で裏付けが見つからなかった）
- 方針: Phase 2 の最初に実機で `ServerChat` に日本語を送り確認。不可なら Pal 版 `manual_announce.js` と同じく「ASCII のみ、それ以外は置換」のサニタイズを入れる。可能なら UTF-8 のまま送る
- 長さ上限は**未確認**のため、暫定 200 文字で制限

---

## 7. MOD 管理（CurseForge）

- ASA の MOD は **CurseForge のプロジェクトID**（数値）で指定し、起動引数 `-mods=ID1,ID2,...` で読み込む。サーバー起動時に自動で更新される（確認済: ark.wiki.gg）。`ActiveMods`（INI）は ASA では不要（確認済）
- Steam Workshop の ID や ASE 用 MOD の ID は使えない（準確認）
- `mods.json` 形式: `[{ "id": "928xxx", "name": "メモ名", "enabled": true }]`（配列順＝優先順。左ほど優先: 確認済）
- 検証: ID は `^[0-9]{1,10}$`、重複禁止、件数上限 30（メモリ・起動時間対策の運用上限）
- MOD 名の自動取得は CurseForge API キーが必要なため行わない（手入力のメモ名）。CurseForge ページへのリンク生成可否は**未確認**
- 危険性の表示:
  - CurseForge に存在しない/取得できない ID を入れると起動に失敗・再起動ループになるとの報告あり（準確認）→ 起動後一定時間 `running` にならない場合、ダッシュボードに「直前の MOD 変更が原因の可能性」を表示し、ワンクリックで「直前の mods 設定に戻して再起動」できるようにする
  - MOD の無効化・削除で、その MOD 由来の建造物・生物・アイテムが消える可能性がある（一般論。**未確認**）→ 変更時は必ず `backup.ps1 -Tag webui_mods` を取得
  - 参加者側の MOD 取得方法（クライアントの自動ダウンロード可否）は**未確認**。参加手順書（user-manager 管轄）への反映が必要
- 反映: 起動引数の変更なので、10章の pending 機構で「次回起動時」に反映

---

## 8. マップ切替とセーブデータ

### 8.1 マップ一覧

ark.wiki.gg（Dedicated server setup）で ASA 用として確認できた識別子:

| 識別子 | マップ | 備考 |
|---|---|---|
| `TheIsland_WP` | アイランド | 現在値 |
| `TheCenter_WP` | センター | |
| `ScorchedEarth_WP` | スコーチドアース | |
| `Ragnarok_WP` | ラグナロク | |
| `Aberration_WP` | アベレーション | |
| `Extinction_WP` | エクスティンクション | |
| `Astraeos_WP` | アストレオス | 有料DLC（wiki）。参加者にも所持が必要かは**未確認** |
| `LostColony_WP` | ロストコロニー | |

- 上表は当初調査時点のもの。現在扱うマップは 0.5節の無料8マップ（Valguero と Genesis を追加、Astraeos と Lost Colony は対象外）。今後の追加分は**許可リストを手で追加**する運用（自由入力は不可）
- DLC マップを参加者が遊ぶのに DLC 所持が必要かはマップごとに**未確認**。切替前の確認ダイアログに注記する
- 目安メモリ（空マップ・既定設定、wiki）: The Island 8〜10GiB、The Center 10.5〜12GiB、Scorched Earth 7.5〜9GiB、Aberration 8〜10GiB、Extinction 7〜8.5GiB（プレイヤー数・ワールドの経過で増加）

### 8.2 セーブデータの扱い

- サーバーのワールドは `ShooterGame\Saved\SavedArks\<マップ名>\` 配下に保存される（**準確認**: ホスティング資料・コミュニティ）。中身は `<Map>.ark`（ワールド）・`*.arkprofile`（キャラ）・`*.arktribe`（トライブ）・日時付きの世代ファイル
- マップごとに別フォルダのため、**マップを切り替えても元のマップのセーブは消えない**（戻せば続きから遊べる）。ただしキャラクター・アイテムはマップ間で自動では引き継がれない（クラスタ設定なしの場合。準確認）
- 実装時に実機で正確なフォルダ構成を確認し、本節を更新する

### 8.3 切替フロー

1. 確認ダイアログ（現マップ → 新マップ、「キャラは引き継がれません」「DLC 注意」「MOD との相性注意」）
2. pending に「MAP 変更」を登録し、反映方法（即時/時刻指定）を選ぶ
3. 反映時: 通知 → `stop_server.ps1` → `backup.ps1 -Tag webui_mapswitch` → 起動引数を変更 → `start_server.bat`
4. 新マップ初回起動はワールド生成で時間がかかるため、`starting` のタイムアウトを通常より長く取る（例: 20分。実測で調整）

---

## 9. バックアップと復元

### 9.1 取得

- 取得処理は既存 `scripts\backup.ps1 -Tag <tag>` に一本化（稼働中なら SaveWorld 後にコピー、`backups\<yyyyMMdd_HHmmss>_<tag>\{SavedArks,Config,SaveGames}`）
- webui が使うタグ: `manual`（手動）、`webui_apply`（設定反映前）、`webui_mods`、`webui_mapswitch`、`webui_prerestore`（復元直前の退避）
- INI 単体の書き込み前バックアップ（停止中の即時保存時）は、軽量な `backups\webui_ini\<ts>_<file>.bak` にも取る（Pal 版 `backupIni()` 相当）。フルバックアップと二重になるが、INI だけを素早く戻せるようにするため

### 9.2 一覧

- `backups\` 直下の `<ts>_<tag>` 形式フォルダを列挙し、日時・タグ・含まれるフォルダ・合計サイズを表示（サイズ計算は重いのでキャッシュ）

### 9.3 復元（危険な操作。Pal 版ワールドリセットの安全策を踏襲）

1. 復元対象と範囲（ワールドのみ / 設定のみ / 両方）を選択
2. 確認文字列 `RESTORE-<yyyyMMdd_HHmmss>` の完全一致を**サーバー側でも再検証**
3. ops.lock 取得 → 稼働中なら通知 → `stop_server.ps1`（失敗したら中止）
4. 現状を `backup.ps1 -Tag webui_prerestore` で退避（失敗したら中止）
5. 選択範囲を `server\ShooterGame\Saved\` にコピーで戻す（新規 `webui\server\restore.ps1`。既存フォルダは削除せず、退避済みであることを確認してから置換）
6. 起動 → 結果を `backups\webui_log\op_*.json` に記録

### 9.4 保持期間（未決 U-5）

`backup.ps1` には世代削除がない。ARK のセーブは肥大化しやすく、ディスクを圧迫する恐れがある。保持ルールは maintenance-scheduler 管轄として相談（推奨: 手動・preupdate は30日、webui_* は14日、ただし最新5件は常に保持）。webui は「合計サイズ・ドライブ空き容量」を表示して警告するに留める。

---

## 10. 保存 〜 再起動反映フロー

### 10.1 前提: 稼働中の INI 書き換えは消える

- 稼働中のサーバーは**終了時に現在の設定を GameUserSettings.ini に書き戻し、稼働中に行った手編集を上書きする**とされる（**準確認**: Steam コミュニティ、ホスティング事業者ガイド。Wildcard 公式の明記は見つからず）。ark.wiki.gg も「起動中に編集した変更は消える」旨を記載（クライアント側 INI の文脈）
- Game.ini が終了時に上書きされるかは**未確認**。安全側に倒して GameUserSettings.ini と同じ扱いにする
- **結論: 稼働中は INI に一切書き込まない。「未反映の変更（pending）」として保持し、停止を確認した後に書き込む**

### 10.2 保存時の分岐

```
[保存] ─┬─ サーバー停止中 ──→ ops.lock取得 → INIバックアップ → INI書き込み → 検証(再読込して一致確認)
        │                     → 変更履歴記録 → 完了（次回起動で有効）
        │
        └─ 稼働中/起動中 ──→ pending_changes.json に追記（同一キーは後勝ちで上書き）
                              → 変更履歴に「保留」として記録
                              → 反映方法に応じてタスク登録（10.4）
```

- pending には変更ごとに `{file, section, key, before, after, savedAt}` を持ち、起動引数・MOD・マップ変更も同じ仕組みに載せる
- pending は画面上で**個別に取り消し**できる。すべて取り消すと予約タスクも削除

### 10.3 反映処理（`webui\server\cli\apply_pending.js`、タスクスケジューラ・画面の両方から呼ぶ）

1. ops.lock を取得（取れなければ「他の処理が実行中」で終了・ログ記録。予約は失敗として画面に表示）
2. 稼働中なら `scripts\stop_server.ps1` を実行。終了コード 1（SaveWorld 失敗・時間内に終了しない）なら**ここで中止**し、INI には触れない（pending は残す）
3. プロセスが 0 件であることを再確認（`Get-ArkProcess`）
4. `scripts\backup.ps1 -Tag webui_apply`（失敗したら中止・起動だけ試みる）
5. **停止後の INI を読み直して**（サーバーが終了時に書き戻した内容をベースに）pending を適用 → アトミック書き込み → 再読込して全キーの一致を検証
6. 起動引数系の pending があれば launch_overrides を更新（5.3 案A）
7. `start_server.bat` を起動 → `running` を待つ（タイムアウトは通常 10 分、マップ切替時 20 分）
8. pending をクリアし、結果を `backups\webui_log\change_*.json` に記録。起動後 5 分経過時点で INI を再読込し、反映した値がサーバーに書き換えられていないか（正規化・拒否されていないか）を確認して差異があれば履歴に警告を残す

### 10.4 反映タイミングの選択肢と通知

| 選択肢 | 動作 | 通知 |
|---|---|---|
| 5分後に反映 | `Ark_WebUI_DelayedApply` を +5 分で登録（Pal 版と同じデバウンス: 再保存で時刻を上書き） | 登録直後に「5分後に再起動」を即時送信（6.5節の文言方針に従う） |
| 時刻指定 | 指定時刻に登録 | 15分前・5分前に `Ark_WebUI_Notify15` / `Notify5`（Pal 版 notify の方式を流用、自己削除型） |
| 予約しない | 次回、webui 経由の停止・再起動・更新時に必ず適用（4.3〜4.6 はいずれも apply_pending の手順を通る） | なし |
| 今すぐ反映 | apply_pending を即時実行 | 即時に「まもなく再起動」 |

- 接続者 0 人なら通知・待機を省略してよい（ListPlayers で判定）
- webui 以外の方法（stop_server.bat を手で実行、PC 再起動、クラッシュ）で止まった場合、pending は残り続ける。ダッシュボードで「停止中です。未反映の変更を今すぐ書き込みますか？」を表示し、停止中なら即時に INI へ適用できるようにする

### 10.5 手動編集との衝突検知

- pending 登録時に対象 INI の `mtime` とハッシュを記録。反映時（手順5）に、停止後 INI の対象キーの値が pending の `before` と異なる場合は、その変更を**適用せず保留のまま残し**、画面で「INI 側で値が変わっています（手編集またはサーバーによる書き戻し）。どちらを採用しますか？」と確認する

---

## 11. 排他制御と既存自動化との整合

### 11.1 ops.lock

- `webui\data\ops.lock`（JSON: `{pid, op, startedAt}`）を「起動・停止・反映・更新・復元・マップ切替・バックアップ」の全破壊的操作で取得。プロセスが存在しない PID のロック、または 60 分超のロックは stale として自動解除（ログ記録）
- webui プロセス内のメモリロック（Pal 版の `busy` フラグ方式）と併用し、画面からの多重クリックは即 409

### 11.2 既存・将来の自動化との関係

| 仕組み | 管轄 | 状態（2026-12-17） | 整合方針 |
|---|---|---|---|
| ARK の定期自動再起動・定期バックアップ | maintenance-scheduler | **未作成**（タスクスケジューラに Ark 系タスクなしを確認） | 作成時に、(1) 同じ ops.lock を確認して webui 処理中はスキップ/待機する、(2) 再起動処理の中で `apply_pending.js` を呼ぶ（＝定期再起動で未反映変更も反映される）、の2点を依頼したい（未決 U-3） |
| webui 発の単発タスク | webui | — | タスク名は `Ark_WebUI_*` に統一（Pal の `Pal_*` と衝突しない）。予約は同時に1つ |
| 定期再起動との時間衝突 | — | — | Pal 版 9.3節と同様、定期再起動の前後10分に webui 予約が重なる場合は自動で +10分 繰り下げ（定期再起動の時刻は設定値として持つ） |
| ARK の更新確認 | maintenance-scheduler / server-ops | 未作成 | 4.6節 |
| `update_server.bat` を手動実行 | server-ops | 既存 | 稼働中は bat 自身が拒否するので衝突しない。webui は実行中ロックを検知できないため、手動実行中は webui 操作を控える運用とする |

タスクの実行ユーザー・権限は Pal 版と同じ「ログオン中ユーザー・Limited」（管理者昇格なし）。

---

## 12. セキュリティ

| 項目 | 方針 |
|---|---|
| 待受アドレス | **既定は `127.0.0.1` のみ**。LAN・Hamachi からの利用は `WEBUI_HOSTS` 環境変数または設定で明示的に追加したときだけ（未決 U-2） |
| ポート | **8091/TCP**（Pal webui 8090、Pal ゲーム 8211、Pal RCON 25575、ARK ゲーム 7777/UDP、ARK RCON 27020 と重複しない）。起動時に使用中なら起動を中止してエラー表示 |
| IP 許可リスト | Pal 版 `ip_allowlist.js` を流用。**既定値を「ループバックのみ」に変更**（`allowPrivateIpv4: false`、`extraAllowedIps: []`）。`req.socket.remoteAddress` のみで判定し、X-Forwarded-For は信用しない |
| 認証 | Pal 版 `auth.js` を流用（scrypt、セッション2時間、メモリ保持）。**パスワードは Pal とは別**（`ark\ascended\webui\config\webui_auth.json`） |
| Cookie | 名前を `ark_webui_sid` にする。Cookie はポート単位で分離されないため、Pal（`pal_webui_sid`）と同じ名前だと同一ホストで互いのセッションを上書きしてしまう。`HttpOnly; SameSite=Strict; Path=/` |
| CSRF | 状態変更 API は POST のみ＋ `SameSite=Strict`＋ `Origin` ヘッダー検証（Pal 版より強化。同一ホスト別ポートの Pal 画面からのリクエストも拒否するため Origin はポートまで一致を要求） |
| ログイン試行 | 5回連続失敗で 5 分ロック（Pal 版に無い追加） |
| 秘密情報 | ServerAdminPassword は API で返さない。ServerPassword はマスク表示、変更時のみ入力。ログ・履歴にはパスワード値を記録しない（`***`） |
| RCON | 127.0.0.1 宛のみ。RCON ポート 27020 の外部公開は不要（server-ops に FW で閉じたままにするよう確認したい） |
| 書き込み許可 | スキーマ定義キーのみ。パス・ファイル名・コマンド引数はすべてサーバー側で許可リスト/正規表現検証（MOD ID、マップ名、EOS ID、バックアップフォルダ名） |
| 子プロセス | `execFile`（シェルを介さない）で引数配列渡し。文字列連結でコマンドを組み立てない |
| TLS | ローカルのみ前提で平文 HTTP。LAN 公開する場合のトレードオフは Pal 版 7.3節と同じ |

---

## 13. Pal 鯖との同時稼働の注意

| 観点 | 内容 | 対策 |
|---|---|---|
| メモリ | 物理 32GB。ASA は空マップでも 7.5〜12GiB（wiki）、Pal は memory_guard の閾値 8000MB まで膨らむ設定。OS・ブラウザ等を含めると両方稼働時は 24〜28GB 程度になり得る | ダッシュボードに PC 全体の使用量と Pal 鯖の使用量（プロセス名 `PalServer-Win64-Shipping-Cmd` の参照のみ）を表示。空き 4GB 未満で警告。DinoCountMultiplier・最大人数・MOD 数に上限を設けた理由もこれ |
| CPU | i7-10700K（8C/16T）。wiki は ASA 1 インスタンスあたり 4 論理コア推奨 | 起動・セーブ・更新を Pal と同時刻にしない（下記） |
| 再起動時刻 | Pal の定期再起動は 6:00 / 18:00 系（現在タスクは Disabled） | ARK の定期再起動を作る場合は 30 分以上ずらすよう maintenance-scheduler に依頼（例: 6:30 / 18:30）。webui の予約も Pal の時刻の前後10分を避ける設定を可能にする |
| プロセス誤認 | Pal のスクリプトは `PalServer*` 名、ARK の `Get-ArkProcess` は実行パス一致で判定しており、互いに誤停止しないことを確認済み | webui も ARK プロセスの判定は common.ps1 経由のみ。Pal プロセスには参照以外で一切触れない |
| Pal の監視スクリプト | `memory_guard.ps1` は Pal プロセスのワーキングセットのみを見る（PC 全体ではない）ため、ARK のメモリ使用で Pal が再起動されることはない。`error_dialog_watcher.ps1` は「エラー」タイトルのダイアログを全ウィンドウから検知するため、ARK 側のエラーダイアログも証拠保全の対象になり得る（実害なし・ログが増えるだけ） | 周知のみ |
| ポート | ARK: 7777/UDP・27020/TCP（RCON）。Pal: 8211/UDP・25575/TCP。webui: 8090（Pal）/ 8091（ARK） | 衝突なし。ARK の 27015/UDP（クエリ）・7778/UDP は ASA での要否が**未確認**（wiki のポート表は ASE と共通の記載） |
| SteamCMD | 各タイトルで別の steamcmd を使用 | 同時更新はディスク I/O が重いので webui の更新は Pal の更新時刻を避ける |
| 管理画面 | 別ポート・別パスワード・別 Cookie | 同じブラウザで両方開いても干渉しない（12章） |

---

## 14. API 設計（案）

| メソッド・パス | 内容 | Phase |
|---|---|---|
| `GET /api/auth/status`・`POST /api/auth/setup`・`POST /api/auth/login`・`POST /api/auth/logout` | Pal 版と同じ | 1 |
| `GET /api/server/status` | 4.1節 | 1 |
| `GET /api/host/resources` | PC 全体メモリ・Pal 鯖メモリ（参照のみ） | 1 |
| `POST /api/server/start` / `POST /api/server/stop` (`{mode: now\|delay5\|at, at}`) | 起動・安全停止 | 1 |
| `POST /api/server/restart` (`{mode, at}`) | 再起動（apply_pending 経由） | 1 |
| `GET /api/schedule` / `POST /api/schedule/cancel` | 予約照会・取消 | 1 |
| `POST /api/world/save` | SaveWorld | 1 |
| `GET /api/logs/tail?lines=50` | ShooterGame.log 末尾 | 1 |
| `GET /api/settings` | スキーマ＋現在値＋pending | 2 |
| `POST /api/settings/save` (`{changes:[{key,value}], apply:{mode,at}}`) | 10.2節 | 2 |
| `GET /api/pending` / `DELETE /api/pending/:id` / `POST /api/pending/apply` | 未反映変更 | 2 |
| `GET /api/players` / `POST /api/players/kick` / `POST /api/players/ban` / `POST /api/players/unban` | 6章 | 2 |
| `POST /api/chat` (`{type: chat\|broadcast, message}`) | 6.5節 | 2 |
| `POST /api/rcon/exec` (`{command, args}`) | 許可リスト方式 | 3 |
| `GET /api/backups` / `POST /api/backups` / `POST /api/backups/restore` | 9章 | 2 |
| `GET /api/launch` / `POST /api/launch/save` | 起動引数 | 3 |
| `GET /api/mods` / `POST /api/mods/save` | 7章 | 3 |
| `POST /api/map/switch` | 8章 | 3 |
| `POST /api/update/check` / `POST /api/update/apply` / `GET /api/update/status` | 4.6節 | 3 |
| `GET /api/history` | 変更・操作履歴 | 1〜2 |
| `GET/POST /api/access-control` | IP 許可リスト | 1 |

---

## 15. Pal 版 webui 部品の流用可否と ARK 向け改修点

実コード（`D:\game_server\pal\webui\server\`）を確認したうえでの判定。**流用は「ARK 側にコピーして改修」であり、Pal 側のファイルは変更しない**（共通ライブラリ化はしない。両アプリを独立に保守できるようにするため）。

| Pal 部品 | 判定 | ARK 向けの改修点 |
|---|---|---|
| `auth.js`（scrypt・セッション） | **そのまま流用** | `AUTH_FILE` は相対パスなので変更不要。ログイン失敗ロック（12章）を追加 |
| `server.js` の Cookie 発行 | 改修して流用 | Cookie 名 `pal_webui_sid` → `ark_webui_sid`、Origin 検証追加、`PORT` 既定 8090→8091、`LISTEN_HOSTS` 既定を `['127.0.0.1']` のみに |
| `server.js` の小道具（`sendJson`/`parseCookies`/`readJsonBody`/静的配信/ルーティング） | **そのまま流用** | ルート定義のみ差し替え |
| `ip_allowlist.js` | **ほぼ流用** | `DEFAULT_CONFIG` を `allowPrivateIpv4:false, extraAllowedIps:[]` に。Hamachi IP のハードコードを除去 |
| `ini_store.js` | **流用不可（方式が違う）** | Pal は `OptionSettings=(...)` 単一行の独自形式。ARK は標準 INI＋重複キーのため `ini_doc.js` を新規作成。`timestamp()`・`backupIni()`・`writeIniAtomic()`（tmp→rename）の考え方だけ流用し、パス・エンコーディング保持処理を追加 |
| `value_codec.js` | 改修して流用 | bool の大文字小文字保持、float の小数点付与、string の引用符処理（ARK INI は基本引用符なし）を変更 |
| `param_schema.js` | **構造のみ流用** | フィールド（key/label/valueType/min/max/recommendedMin/Max/maxReason/tier/impactExamples）は踏襲し、`file`・`section` を追加。中身は 5章で全面新規 |
| `change_log.js` | 改修して流用 | 保存先を `D:\game_server\ark\ascended\backups\webui_log`、種別に `pending`/`apply`/`rcon`/`restore`/`mods`/`mapswitch` を追加、パスワード値のマスク |
| `restart_scheduler.js` | 改修して流用 | 実行対象を `restart_server.bat` → `node cli\apply_pending.js` に。タスク名 `Ark_WebUI_DelayedApply`/`Ark_WebUI_DelayedStop`/`Ark_WebUI_Notify15/5`。定期再起動時刻（FIXED_RESTART_TIMES）は設定値化（ARK の定期タスクは未作成のため） |
| `scheduled_task_helper.ps1` | **そのまま複製** | 変更なし（タスク名は引数で渡すため） |
| `notify_players.ps1`（RCON 自作実装＋自己削除） | 改修して流用 | RCON 部分は ARK の `common.ps1`（`Invoke-ArkRcon`）を dot-source して置き換え、三重実装を避ける。Pal の「スペース→_」「マルチバイト→?」サニタイズは ARK で要否を実機確認（6.5節）。鮮度ガード・自己削除ロジックは流用 |
| `manual_announce.js` | 改修して流用 | 送信コマンドを `ServerChat`/`Broadcast` から選択式に。長さ上限・サニタイズは 6.5節に従う |
| `stop_server.ps1`（Pal 停止ロジックの複製） | **流用しない** | ARK は既存 `scripts\stop_server.ps1` を呼ぶだけで済む（停止ロジックの複製が不要になる点が Pal 版より良い） |
| `update_manager.js`（即時実行→ステータスポーリング） | 方式を流用 | 呼ぶスクリプトを ARK の stop → `update_server.bat` → start の連鎖に。ps1 の stdout 文字化け対策（ステータスは UTF-8 JSON ファイル経由で受け取る）を踏襲 |
| `world_reset.js` / `.ps1` | 方式のみ流用 | 「確認文字列のサーバー側再検証・事前退避・プロセス内ロック」を 9.3節の復元に流用。ワールドリセット機能自体は ARK では作らない（必要ならマップ切替＋バックアップ復元で代替） |
| `memory_guard_store.js` | 流用しない | ARK のメモリ監視は未計画。ダッシュボードの表示のみ |
| `announcement.js`（Discord 告知文生成） | 任意で流用（Phase 4） | 変更差分から告知 Markdown を作るロジックはスキーマ構造が同じなら流用可。保存先 `ark\ascended\webui\docs\` |
| `public\`（index/app/login/style） | **骨組みを流用** | タブ・パラメータカード・差分ダイアログ・予約バナーの HTML/CSS を流用し、タブ構成を 3.1節に差し替え。タイトル・配色を変えて Pal 画面と見分けやすくする |

---

## 16. 段階的な実装計画

| Phase | 内容 | 本番影響 | 完了条件 |
|---|---|---|---|
| **0** | 本設計書の承認、未決事項の決定、ARK 鯖の構築完了（別エージェント）を待つ | なし | オーナー承認 |
| **1** 参照＋基本操作 | 認証・IP 制限・ダッシュボード（状態/メモリ/ログ）・起動・安全停止（即時/5分後/時刻）・ワールド保存・履歴 | 起動/停止を行う（**初回動作確認の前にオーナー確認**） | 停止→起動を webui から 1 往復成功、Pal 鯖に影響がないことを確認 |
| **2** 設定編集 | `ini_doc.js`・スキーマ・pending 機構・apply_pending・予約通知・プレイヤー一覧/キック/チャット・バックアップ一覧/取得/復元 | **INI 書き込みを伴う（初回はオーナー確認、テスト用に INI のコピーで単体試験してから実ファイルへ）** | 稼働中保存→予約反映→再起動後に値が保持されていることを確認。手編集衝突ケースの試験 |
| **3** 起動引数・MOD・マップ・更新 | 未決 U-1 の方式で起動引数管理、MOD、マップ切替、更新確認/適用、BAN/管理者リスト、許可リスト方式 RCON | start_server.bat の改修（server-ops 依頼）を伴う可能性 | MOD 追加→起動→MOD ロードを確認、MOD 戻し機能の試験、マップ切替往復 |
| **4** 仕上げ | 告知文生成、Game.ini 配列項目の生テキスト編集、利用手順書・保守文書（`05_admin_webui_guide.md`） | なし | ドキュメント整備 |

各 Phase の着手前に本書を更新し、実装中の設計変更も本書に反映する。

---

## 17. 実装フェーズで実機確認する項目（未確認事項の一覧）

1. 稼働中に GameUserSettings.ini / Game.ini を書き換え → 停止後に上書きされるか（10.1節の前提確認。テストは本番データのコピーで）
2. サーバーが書き戻す INI のエンコーディング・改行コード
3. `ListPlayers` の応答形式と ID 種別、`KickPlayer`/`BanPlayer` に渡す ID（EOS ID か）
4. RCON での日本語メッセージ可否・長さ上限
5. `SavedArks\<Map>\` の実際のファイル構成、BAN 一覧・参加許可リストファイルの場所
6. 起動完了ログの文言（`advertising for join`）と起動所要時間（マップ別）
7. ASA で 27015/UDP・7778/UDP が必要か
8. CurseForge に存在しない MOD ID 指定時の挙動
9. Game.ini の `[/Script/ShooterGame.ShooterGameMode]` 項目が反映されること

---

## 18. 未決事項（オーナーに決めてほしい点と推奨案）

| ID | 決めてほしいこと | 選択肢 | 推奨 |
|---|---|---|---|
| **U-1** | 起動引数（マップ・最大人数・MOD・BattlEye 等）を webui から変更できるようにするか | A: server-ops に start_server.bat を「launch_overrides.cmd があれば読む」形へ1回改修してもらう / B: webui が独自に exe を起動 / C: 当面は参照のみ | **A**（Phase 3 で実施。Phase 1〜2 は C 相当） |
| **U-2** | 管理画面へのアクセス範囲 | ローカル PC のみ / LAN も許可 / Hamachi も許可 | **ローカルのみ**（ご依頼どおり既定）。必要になったら設定で LAN を追加 |
| **U-3** | ARK の定期自動再起動を作る場合の連携 | maintenance-scheduler のタスクが ops.lock を見て、再起動時に apply_pending を呼ぶ / 連携しない | **連携する**（時刻は Pal から30分以上ずらす。例 6:30・18:30） |
| **U-4** | 稼働中に保存したときの既定の反映方法 | 5分後 / 時刻指定 / 次回再起動まで保留 | **次回再起動まで保留を既定**、ダイアログで5分後・時刻指定を選べる（個人鯖で遊んでいる最中に突然落ちない方を優先） |
| **U-5** | バックアップの保持期間 | 無期限 / 世代削除あり | **世代削除あり**（手動・preupdate 30日、webui_* 14日、最新5件は常に保持）。実装は maintenance-scheduler と相談 |
| **U-6** | RCON の実装方式 | rcon.ps1 呼び出し（既存実装を再利用、1回あたり PowerShell 起動で 0.5〜1秒）/ Node の `net` で自前実装（高速、ただし三重実装） | **rcon.ps1 呼び出し**で開始し、ポーリングが重ければ Node 実装を追加検討 |
| **U-7** | 安全停止に失敗したとき（SaveWorld 応答なし等）の強制終了ボタン | 提供しない / 確認文字列付きで提供 | **当面は提供しない**（セーブ破損リスク。手動対応） |
| **U-8** | ARK の更新確認スクリプト | maintenance-scheduler が Pal の auto_update_check.ps1 相当を ARK 用に作る / webui 内で実装 | **maintenance-scheduler 作成**（Pal と同じ構成に揃える） |
| **U-9** | プレイヤー機能の範囲 | 一覧・キック・チャットのみ / BAN・管理者・参加許可リストまで | Phase 2 は一覧・キック・チャット、**BAN 等は Phase 3**（ID 仕様の実機確認後） |
| **U-10** | 最大人数・野生生物数・MOD 数のハード上限 | 本書の値（最大人数20、DinoCount 3.0、MOD 30件）/ 別の値 | **本書の値**（Pal 同時稼働のメモリを考慮） |

---

## 19. 他エージェントへの確認・依頼事項（承認後）

- server-ops: U-1 案A の `start_server.bat` 改修可否、RCON ポート 27020 を FW で外部に開けていないことの確認、webui 用 8091/TCP は FW 規則を作らない（ローカルのみ）
- maintenance-scheduler: U-3・U-5・U-8
- user-manager: MOD 導入時・マップ切替時の参加者向け手順書への反映

---

## 20. 変更履歴

| 日付 | 内容 |
|---|---|
| 2026-12-17 | 初版作成（設計のみ、未実装） |
| 2026-12-17 | Phase 1 を実装。0.3節を追加（当初設計との差） |
| 2026-12-17 | Phase 2 を実装。0.4節を追加 |
| 2026-12-17 | Phase 3 を実装。0.5節を追加、8.1節の Valguero の記述を更新 |
| 2026-12-18 | 画面の UI/UX を改善。0.6節を追加 |
| 2026-12-18 | 反映までの案内と CurseForge の MOD 検索を追加。0.7節を追加 |

---

## 21. 出典

- ARK Official Community Wiki「Server configuration」（設定ファイルの場所、各キーの既定値・説明・ASA 対応、`-mods`・`-WinLiveMaxPlayers`・`-ServerPlatform`・`-NoBattlEye` がコマンドライン専用であること、`ActiveMods` 不要）: https://ark.wiki.gg/wiki/Server_configuration
- ARK Official Community Wiki「Dedicated server setup」（App ID 2430930、ASA は `-port=` が必要、ASA マップ識別子一覧、マップ別メモリ目安、4論理コア推奨、ポート表）: https://ark.wiki.gg/wiki/Dedicated_server_setup
- ARK Official Community Wiki「Console commands」（KickPlayer/BanPlayer/ListPlayers/SaveWorld/DoExit/Broadcast/ServerChat/ServerChatTo（ASA は EOS ID）/GetChat/SetTimeOfDay）: https://ark.wiki.gg/wiki/Console_commands
- 稼働中の INI 編集が終了時に上書きされる件（コミュニティ・事業者情報。準確認）:
  - https://steamcommunity.com/app/2399830/discussions/0/3941273178898192957
  - https://apexminecrafthosting.com/guides/ark-survival-ascended/ark-survival-ascended-server-settings-guide/
- サーバーのセーブ場所 `ShooterGame/Saved/SavedArks/<Map>_WP/`（準確認）:
  - https://apexminecrafthosting.com/guides/ark-survival-ascended/how-to-transfer-saves-between-ark-survival-ascended-servers/
  - https://server.nitrado.net/en-GB/guides/restoring-an-ark-survival-ascended-save-game-server-guide
- MOD（CurseForge プロジェクトID、`-mods=`、存在しない ID での起動失敗報告）:
  - https://support.curseforge.com/support/solutions/articles/9000232983-how-to-install-ark-survival-ascended-mods-in-game
  - https://steamcommunity.com/app/2399830/discussions/0/3881599433116059557
- 管理者・参加許可リスト（EOS ID、ファイル場所。準確認/未確認）:
  - https://www.itechguides.com/how-to-add-admins-to-an-ark-survival-ascended-server/
  - https://steamcommunity.com/app/2399830/discussions/0/3881599433118688519
- RCON 全般（事業者ガイド）:
  - https://www.gamehostbros.com/guides/games/ark-survival-ascended/using-rcon
  - https://xgamingserver.com/docs/ark-survival-ascended/rcon-setup
