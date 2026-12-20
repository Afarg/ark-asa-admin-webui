# Read-only status probe for the ARK webui. Prints one JSON line. ASCII only.
. "$PSScriptRoot\..\..\scripts\common.ps1"
[Console]::OutputEncoding = [Text.Encoding]::UTF8

$out = @{ processes = 0; pid = $null; startedAt = $null; memoryBytes = $null; commandLine = $null
          rcon = $false; players = $null; playerList = @(); palRunning = $false; palMemoryBytes = 0 }

$ark = @(Get-ArkProcess)
$out.processes = $ark.Count
if ($ark.Count -gt 0) {
    $p = $ark[0]
    $out.pid = [int]$p.ProcessId
    if ($p.CreationDate) { $out.startedAt = $p.CreationDate.ToUniversalTime().ToString('o') }
    $out.memoryBytes = [long]$p.WorkingSetSize
    $out.commandLine = $p.CommandLine
    try {
        $res = [string](Invoke-ArkRcon 'ListPlayers' 5)
        $out.rcon = $true
        # "0. Name, ID"
        $out.playerList = @($res -split "`n" | ForEach-Object {
            if ($_ -match '^\s*\d+\.\s*(.*),\s*([^,\s]+)\s*$') { @{ name = [string]$Matches[1]; id = [string]$Matches[2] } }
        })
        $out.players = $out.playerList.Count
    } catch { }
}

# Palworld server: memory is displayed for reference only
$pal = @(Get-Process -Name 'PalServer-Win64-Shipping-Cmd' -ErrorAction SilentlyContinue)
if ($pal.Count -gt 0) {
    $out.palRunning = $true
    $out.palMemoryBytes = [long]($pal | Measure-Object WorkingSet64 -Sum).Sum
}
$out | ConvertTo-Json -Compress -Depth 4
