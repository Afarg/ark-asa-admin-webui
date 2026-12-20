# 初期設定ファイルを生成する(パスワードはランダム)。既存の GameUserSettings.ini は上書きしない。
. "$PSScriptRoot\common.ps1"

if (Test-Path -LiteralPath $GusPath) { Write-Host "既に存在するため何もしません: $GusPath"; exit 0 }

function New-RandomPassword([int]$Length) {
    # 読み間違えやすい文字(0,o,1,l,i)を除いた英数字
    $chars = 'abcdefghjkmnpqrstuvwxyz23456789'
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    $b = New-Object byte[] 1
    $sb = New-Object Text.StringBuilder
    $max = 256 - (256 % $chars.Length)
    while ($sb.Length -lt $Length) {
        $rng.GetBytes($b)
        if ($b[0] -lt $max) { [void]$sb.Append($chars[$b[0] % $chars.Length]) }
    }
    $sb.ToString()
}

New-Item -ItemType Directory -Force -Path $ConfigDir | Out-Null
$gus = @(
    '[ServerSettings]'
    "ServerPassword=$(New-RandomPassword 10)"
    "ServerAdminPassword=$(New-RandomPassword 20)"
    'RCONEnabled=True'
    'RCONPort=27020'
    'AutoSavePeriodMinutes=15.0'
    'DifficultyOffset=1.0'
    'XPMultiplier=1.0'
    'TamingSpeedMultiplier=1.0'
    'HarvestAmountMultiplier=1.0'
    ''
    '[SessionSettings]'
    'SessionName=ASA Private Server'
    ''
)
[IO.File]::WriteAllLines($GusPath, [string[]]$gus, [Text.Encoding]::ASCII)
Write-Host "作成しました: $GusPath"
