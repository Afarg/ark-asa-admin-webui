# ARK: Survival Ascended サーバー管理スクリプト共通処理 (Windows PowerShell 5.1 / UTF-8 BOM)
$ErrorActionPreference = 'Stop'

$ArkRoot   = Split-Path -Parent $PSScriptRoot
$ServerDir = Join-Path $ArkRoot 'server'
$ServerExe = Join-Path $ServerDir 'ShooterGame\Binaries\Win64\ArkAscendedServer.exe'
$SavedDir  = Join-Path $ServerDir 'ShooterGame\Saved'
$ConfigDir = Join-Path $SavedDir 'Config\WindowsServer'
$GusPath   = Join-Path $ConfigDir 'GameUserSettings.ini'

# このフォルダの実行ファイルから起動した ARK サーバーだけを返す。
# 実行パスが取得できないプロセス(権限差など)は、安全側に倒して「稼働中」とみなす。
function Get-ArkProcess {
    @(Get-CimInstance Win32_Process -Filter "Name='ArkAscendedServer.exe'" |
        Where-Object { -not $_.ExecutablePath -or $_.ExecutablePath -eq $ServerExe })
}

# ini の指定セクションからキーの値を返す(無ければ $null)
function Get-IniValue([string]$Path, [string]$Section, [string]$Key) {
    $current = ''
    foreach ($line in Get-Content -LiteralPath $Path) {
        if ($line -match '^\s*\[(.+)\]\s*$') { $current = $Matches[1]; continue }
        if ($current -eq $Section -and $line -match ('^\s*' + [regex]::Escape($Key) + '\s*=(.*)$')) {
            return $Matches[1].Trim()
        }
    }
    return $null
}

function Read-RconExact($Stream, [int]$Count) {
    $buf = New-Object byte[] $Count
    $off = 0
    while ($off -lt $Count) {
        $n = $Stream.Read($buf, $off, $Count - $off)
        if ($n -le 0) { throw 'RCON: サーバーが接続を閉じました' }
        $off += $n
    }
    return , $buf
}

function Send-RconPacket($Stream, [int]$Id, [int]$Type, [string]$Body) {
    $bytes = [Text.Encoding]::UTF8.GetBytes($Body)
    $ms = New-Object IO.MemoryStream
    $w = New-Object IO.BinaryWriter($ms)
    $w.Write([int]($bytes.Length + 10))
    $w.Write($Id)
    $w.Write($Type)
    $w.Write($bytes)
    $w.Write([byte]0)
    $w.Write([byte]0)
    $data = $ms.ToArray()
    $Stream.Write($data, 0, $data.Length)
}

function Receive-RconPacket($Stream) {
    $size = [BitConverter]::ToInt32((Read-RconExact $Stream 4), 0)
    if ($size -lt 10 -or $size -gt 1048576) { throw "RCON: 不正なパケット長 $size" }
    $p = Read-RconExact $Stream $size
    [pscustomobject]@{
        Id   = [BitConverter]::ToInt32($p, 0)
        Type = [BitConverter]::ToInt32($p, 4)
        Body = [Text.Encoding]::UTF8.GetString($p, 8, $size - 10)
    }
}

# 127.0.0.1 の RCON にコマンドを1つ送り、応答本文を返す。パスワードは ini から読む。
function Invoke-ArkRcon([string]$Command, [int]$TimeoutSec = 30) {
    $password = Get-IniValue $GusPath 'ServerSettings' 'ServerAdminPassword'
    $port = Get-IniValue $GusPath 'ServerSettings' 'RCONPort'
    if (-not $password -or -not $port) { throw "RCON設定が $GusPath にありません" }

    $client = New-Object Net.Sockets.TcpClient
    try {
        $client.Connect('127.0.0.1', [int]$port)
        $client.ReceiveTimeout = $TimeoutSec * 1000
        $client.SendTimeout = $TimeoutSec * 1000
        $stream = $client.GetStream()

        Send-RconPacket $stream 1 3 $password
        do { $r = Receive-RconPacket $stream } while ($r.Type -ne 2)
        if ($r.Id -eq -1) { throw 'RCON: 認証に失敗しました' }

        Send-RconPacket $stream 2 2 $Command
        do { $r = Receive-RconPacket $stream } while ($r.Id -ne 2)
        return $r.Body.Trim()
    }
    finally { $client.Close() }
}
