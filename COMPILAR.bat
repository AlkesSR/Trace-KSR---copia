@echo off
cd /d "%~dp0"

:: 1. Cierra el servidor si estaba abierto
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":8000 " ^| findstr "LISTENING"') do (
    taskkill /F /PID %%a >nul 2>&1
)

:: 2. Compila el .exe
py -m PyInstaller --noconfirm --onedir --windowed --icon="utiles\icono\favicon.ico" --name="RF-TRACE" --hidden-import="pna_engine" --hidden-import="word_engine" --hidden-import="docx" --hidden-import="tkinter" --hidden-import="tkinter.filedialog" main.py

:: 3. Copia automaticamente la interfaz, carpetas y BBDD dentro de dist\RF-TRACE
copy /Y "*.html" "dist\RF-TRACE\" >nul
copy /Y "*.js" "dist\RF-TRACE\" >nul
copy /Y "*.css" "dist\RF-TRACE\" >nul
if exist "datos" xcopy /E /I /Y "datos" "dist\RF-TRACE\datos" >nul

xcopy /E /I /Y "estados" "dist\RF-TRACE\estados" >nul
xcopy /E /I /Y "Estados predeterminados" "dist\RF-TRACE\Estados predeterminados" >nul
xcopy /E /I /Y "ejemplos" "dist\RF-TRACE\ejemplos" >nul
xcopy /E /I /Y "Archivos necesarios" "dist\RF-TRACE\Archivos necesarios" >nul
xcopy /E /I /Y "utiles" "dist\RF-TRACE\utiles" >nul

echo.
echo Compilacion completada en dist\RF-TRACE\RF-TRACE.exe
pause