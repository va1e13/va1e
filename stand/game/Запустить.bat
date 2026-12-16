@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Игра запускается: http://localhost:8787
echo Чтобы остановить — закрой это окно.
start "" "http://localhost:8787"
node --disable-warning=ExperimentalWarning tools/dev.js
pause
