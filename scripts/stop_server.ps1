# 安全停止: RCON で SaveWorld -> DoExit し、プロセス終了まで待つ。強制終了はしない。
# 終了コード: 0=停止完了(または元々停止) 1=失敗(サーバーは残っている可能性あり)
param([int]$WaitSec = 180)
. "$PSScriptRoot\common.ps1"

if ((Get-ArkProcess).Count -eq 0) { Write-Host 'ARKサーバーは起動していません。'; exit 0 }

try {
    Write-Host 'SaveWorld を送信します...'
    $res = Invoke-ArkRcon 'SaveWorld' 120
    Write-Host "  応答: $res"
}
catch {
    Write-Host "SaveWorld に失敗したため停止を中止します: $($_.Exception.Message)"
    Write-Host '起動処理中の場合は、起動完了後にもう一度実行してください。'
    exit 1
}
if ($res -notmatch 'World Saved') {
    Write-Host 'セーブ完了の応答(World Saved)が確認できないため停止を中止します。'
    exit 1
}

try {
    Write-Host 'DoExit を送信します...'
    $res = Invoke-ArkRcon 'DoExit'
    Write-Host "  応答: $res"
}
catch {
    # 終了処理で応答前に切断されることがあるため、プロセス終了の有無で判定する
    Write-Host "  DoExit の応答なし: $($_.Exception.Message)"
}

$limit = (Get-Date).AddSeconds($WaitSec)
while ((Get-Date) -lt $limit) {
    if ((Get-ArkProcess).Count -eq 0) { Write-Host '停止しました。'; exit 0 }
    Start-Sleep -Seconds 2
}
Write-Host "$WaitSec 秒待ってもプロセスが残っています。ログを確認してください。"
exit 1
