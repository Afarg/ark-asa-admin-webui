@echo off
rem Safe stop: SaveWorld -> DoExit via RCON
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\stop_server.ps1"
exit /b %errorlevel%
