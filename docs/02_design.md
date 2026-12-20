# ARK: Survival Ascended 鯖構成 設計書

作成日: 2026-12-17

## 1. 目的と前提

- 身内向けの少人数個人サーバー(最大 8 人)。非商用。
- この Windows PC(i7-10700K / RAM 32 GB)1 台、1 インスタンス、マップは `TheIsland_WP`。
- ASA の専用サーバーは Windows が必要(Linux ネイティブ非対応)。
- 管理画面の設計は `04_admin_webui_design.md`。

## 2. 構成

```
管理画面 / バッチ ──> scripts\*.ps1 ──RCON (127.0.0.1:27020)──> ArkAscendedServer.exe
                                    └─> GameUserSettings.ini / backups\
参加者 ──UDP 7777 (+27015)──────────────────────────────────> ArkAscendedServer.exe
```

## 3. 設計判断

| 項目 | 判断 | 理由 |
|---|---|---|
| パスワードの置き場所 | ini のみ。起動引数に含めない | コマンドラインはプロセス一覧から読めるため |
| 停止方法 | SaveWorld の応答確認後に DoExit、終了を待つ。強制終了しない | セーブ欠損の回避 |
| 稼働判定 | 実行ファイルのフルパス一致 | 他フォルダのインスタンスを誤認しない。パスが読めない場合は稼働中扱い |
| 更新 | 停止確認 → バックアップ → SteamCMD validate(最大 3 回) | 共通ルールと SteamCMD 初回エラー対策 |
| 最大人数 | `-WinLiveMaxPlayers=8` | ASA では ini の `MaxPlayers` を置き換える |
| BattlEye | 有効 | 参加者の追加設定が不要。無効化は手順書 4 章 |
| クロスプレイ | `-ServerPlatform` 未指定 | 未指定は全プラットフォーム許可。PC のみにする場合は `-ServerPlatform=PC` |
| MOD | なし | 導入する場合は `-mods=<CurseForge のプロジェクトID>` |

## 4. 管理画面向けのインターフェース

管理画面は独自に停止・バックアップを実装せず、次を呼び出すことを推奨する。

| 呼び出し | 終了コード |
|---|---|
| `start_server.bat` | 0=起動指示を出した(起動完了ではない) / 1=未導入・起動中など |
| `stop_server.bat` | 0=停止完了または元々停止 / 1=失敗 |
| `update_server.bat` | 0=成功 / 1=稼働中・失敗 |
| `scripts\backup.ps1 [-Tag 名前]` | 0=成功 / 1=失敗 |
| `scripts\rcon.ps1 <コマンド>` | 0=応答あり / 1=接続・認証失敗 |

- 起動引数: `start_server.bat` は `webui\config\launch_overrides.cmd` があれば読み込んで値を上書きし、無料の8マップ以外は起動しない（詳細は `04_admin_webui_design.md` 0.5節）。
- 状態判定: プロセス有無(停止中)→ RCON 応答なし(起動処理中)→ RCON 応答あり(稼働中)。
- ini はセクション単位で読み書きし、書き込みは停止中のみ。サーバーがキーの追加・削除を行うため、行番号に依存しない。
- RCON の日本語(Broadcast 等)の文字化けの有無は未確認。

## 5. バックアップ・更新の運用

- 手動と更新前の自動取得のみ。定期実行(タスクスケジューラ)は未登録。必要になったら maintenance-scheduler が担当する。
- ゲーム更新でクライアントとバージョンがずれたら `update_server.bat` を実行する。

## 6. セキュリティ上の注意

- RCON は全アドレスで待ち受ける。受信許可規則は UDP 7777 / 27015 のみで、RCON の許可規則は無い(全ポート許可の 2 件は無効化済み。手順書 6 章)。LAN / Hamachi からの到達可否は実測していない。
- ルーターで TCP 27020 を公開しない。
