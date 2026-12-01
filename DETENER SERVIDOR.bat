@echo off
cd /d "%~dp0"

set ENCONTRADO=0
taskkill /F /IM "RF-TRACE.exe" >nul 2>&1
if %errorlevel%==0 set ENCONTRADO=1

for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":8000 " ^| findstr "LISTENING"') do (
    taskkill /F /PID %%a >nul 2>&1
    set ENCONTRADO=1
)

if "%ENCONTRADO%"=="1" (
    powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.MessageBox]::Show('Servidor RF-TRACE detenido correctamente.', 'RF-TRACE', 'OK', 'Information')" >nul
) else (
    powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.MessageBox]::Show('El servidor RF-TRACE no estaba abierto.', 'RF-TRACE', 'OK', 'Warning')" >nul
)
exit