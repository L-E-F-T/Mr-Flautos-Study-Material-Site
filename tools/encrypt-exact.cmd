@echo off
rem Encrypts the exact-wording packs with the class password. See tools/encrypt-exact.mjs.
cd /d "%~dp0.."
node tools\encrypt-exact.mjs %*
echo.
pause
