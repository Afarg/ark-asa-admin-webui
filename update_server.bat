@echo off
rem ARK: Survival Ascended dedicated server - install / update (App ID 2430930)
setlocal
set "ROOT=%~dp0"
set "LOG=%ROOT%steamcmd\update_last.log"

powershell -NoProfile -ExecutionPolicy Bypass -Command ". '%ROOT%scripts\common.ps1'; if ((Get-ArkProcess).Count -gt 0) { exit 1 }"
if errorlevel 1 (
    echo ARK server is running, or the process check failed. Run stop_server.bat first.
    exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%scripts\backup.ps1" -Tag preupdate
if errorlevel 1 (
    echo Backup failed. Update aborted.
    exit /b 1
)

rem Retry: the first SteamCMD run may fail with "Missing configuration" after self-update
for /l %%i in (1,1,3) do (
    "%ROOT%steamcmd\steamcmd.exe" +force_install_dir "%ROOT%server" +login anonymous +app_update 2430930 validate +quit > "%LOG%" 2>&1
    findstr /c:"Success! App '2430930' fully installed" "%LOG%" >nul && goto :ok
    echo Attempt %%i failed.
)
echo Update FAILED. See %LOG%
exit /b 1

:ok
echo Update succeeded. See %LOG%
exit /b 0
