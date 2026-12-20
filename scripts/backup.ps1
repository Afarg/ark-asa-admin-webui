# セーブデータと設定を backups\<日時>\ に複製する。
# 稼働中は RCON の SaveWorld を実行してから複製する(整合性は停止中の方が確実)。
param([string]$Tag = 'manual')
. "$PSScriptRoot\common.ps1"

if (-not (Test-Path -LiteralPath $SavedDir)) { Write-Host 'バックアップ対象がまだありません。'; exit 0 }

if ((Get-ArkProcess).Count -gt 0) {
    try { Write-Host "SaveWorld: $(Invoke-ArkRcon 'SaveWorld' 120)" }
    catch { Write-Host "SaveWorld に失敗したためバックアップを中止します: $($_.Exception.Message)"; exit 1 }
}

$dest = Join-Path $ArkRoot ('backups\{0}_{1}' -f (Get-Date -Format 'yyyyMMdd_HHmmss'), $Tag)
New-Item -ItemType Directory -Path $dest | Out-Null
foreach ($name in 'SavedArks', 'Config', 'SaveGames') {
    $src = Join-Path $SavedDir $name
    if (Test-Path -LiteralPath $src) { Copy-Item -LiteralPath $src -Destination $dest -Recurse }
}
Write-Host "バックアップ完了: $dest"
exit 0
