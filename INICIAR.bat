@echo off
cd /d "%~dp0"

taskkill /F /IM "RF-TRACE.exe" >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":8000 " ^| findstr "LISTENING"') do (
    taskkill /F /PID %%a >nul 2>&1
)

where pyw >nul 2>&1
if %errorlevel%==0 (
    start "" /B pyw main.py
) else (
    start "" /B pythonw main.py
)

powershell -NoProfile -Command "for($i=0;$i -lt 40;$i++){try{$r=Invoke-WebRequest -Uri 'http://127.0.0.1:8000/api/bootstrap' -UseBasicParsing -TimeoutSec 1; if($r.StatusCode -eq 200){break}}catch{}; Start-Sleep -Milliseconds 200}"

start "" "http://127.0.0.1:8000"