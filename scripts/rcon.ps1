# 使い方: powershell -ExecutionPolicy Bypass -File rcon.ps1 ListPlayers
param([Parameter(Mandatory = $true, ValueFromRemainingArguments = $true)][string[]]$Command)
. "$PSScriptRoot\common.ps1"
try { Invoke-ArkRcon ($Command -join ' ') }
catch { Write-Host "RCONエラー: $($_.Exception.Message)"; exit 1 }
