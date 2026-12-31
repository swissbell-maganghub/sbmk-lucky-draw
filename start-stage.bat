@echo off
rem Opens the LED stage in its own fullscreen Chrome window where sound works
rem right away, including after a refresh (no click needed).
rem Other address:  start-stage.bat https://your-domain.com/stage
setlocal
set "URL=%~1"
if "%URL%"=="" set "URL=http://localhost:3001/stage"

set "CHROME=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" (
  echo Google Chrome was not found on this computer.
  pause
  exit /b 1
)

start "" "%CHROME%" --user-data-dir="%LOCALAPPDATA%\Beyond2027Stage" --autoplay-policy=no-user-gesture-required --no-first-run --no-default-browser-check --start-fullscreen --app="%URL%"
