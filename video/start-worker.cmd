@echo off
rem REMORI memory-video worker: keeps running on this PC and restarts 30s after it stops.
rem Started at login by the Startup entry REMORI-video-worker.cmd (owner OK 2026-10-13). Move to AWS Lambda before sales.
cd /d "%~dp0"
:loop
call npm run worker >> "%LOCALAPPDATA%\remori-worker.log" 2>&1
timeout /t 30 /nobreak >nul
goto loop
