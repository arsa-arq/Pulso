@echo off
rem Abre Pulso en Google Chrome. Si el servidor local no esta en marcha, lo inicia en una ventana minimizada.
setlocal
set "URL=http://127.0.0.1:4317/"
cd /d "%~dp0"

powershell -NoProfile -Command "try { (New-Object Net.Sockets.TcpClient('127.0.0.1', 4317)).Close(); exit 0 } catch { exit 1 }" >nul 2>&1
if errorlevel 1 (
  where node >nul 2>&1 || (echo No se encontro Node.js. Instala Node.js y vuelve a intentarlo. & pause & exit /b 1)
  start "Servidor Pulso" /min cmd /k node server.mjs
  timeout /t 2 /nobreak >nul
)

set "CHROME="
for %%P in ("%ProgramFiles%\Google\Chrome\Application\chrome.exe" "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" "%LocalAppData%\Google\Chrome\Application\chrome.exe") do (
  if not defined CHROME if exist %%P set "CHROME=%%~P"
)
if defined CHROME (
  start "" "%CHROME%" "%URL%"
) else (
  echo No se encontro Google Chrome. Se abrira Pulso en el navegador predeterminado.
  start "" "%URL%"
)
endlocal
