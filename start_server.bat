@echo off
rem ARK: Survival Ascended dedicated server - start
setlocal

rem ===== launch settings =====
set "MAP=TheIsland_WP"
set "GAMEPORT=7777"
set "MAXPLAYERS=8"
rem To run without BattlEye set: BATTLEYE_OPT=-NoBattlEye  (see docs\01_setup_guide.md)
set "BATTLEYE_OPT="
set "MODS_OPT="
set "EXTRA_OPT="

set "ROOT=%~dp0"
rem Values saved by the admin web UI override the settings above
if exist "%ROOT%webui\config\launch_overrides.cmd" call "%ROOT%webui\config\launch_overrides.cmd"
set "BIN=%ROOT%server\ShooterGame\Binaries\Win64"

rem Free maps only (same list as webui\server\launch.js). Paid maps are refused.
set "MAP_OK="
for %%m in (TheIsland_WP ScorchedEarth_WP TheCenter_WP Aberration_WP Extinction_WP Ragnarok_WP Valguero_WP Genesis_WP) do if "%MAP%"=="%%m" set "MAP_OK=1"
if not defined MAP_OK (
    echo Map is not in the allowed free map list.
    exit /b 1
)

if not exist "%BIN%\ArkAscendedServer.exe" (
    echo Server not installed. Run update_server.bat first.
    exit /b 1
)
if not exist "%ROOT%server\ShooterGame\Saved\Config\WindowsServer\GameUserSettings.ini" (
    echo GameUserSettings.ini not found. Run scripts\init_config.ps1 first.
    exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -Command ". '%ROOT%scripts\common.ps1'; if ((Get-ArkProcess).Count -gt 0) { exit 1 }"
if errorlevel 1 (
    echo ARK server is already running, or the process check failed.
    exit /b 1
)

start "ArkAscendedServer" /D "%BIN%" "%BIN%\ArkAscendedServer.exe" %MAP%?listen -port=%GAMEPORT% -WinLiveMaxPlayers=%MAXPLAYERS% -servergamelog -log %BATTLEYE_OPT%%MODS_OPT%%EXTRA_OPT%
echo Server is starting. Wait for "advertising for join" in server\ShooterGame\Saved\Logs\ShooterGame.log
exit /b 0
