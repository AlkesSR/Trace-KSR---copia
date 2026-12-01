@echo off
chcp 65001 >nul
title RF-TRACE — Instalador Automático de Requisitos
color 0B

echo ============================================================
echo        RF-TRACE — INSTALACION AUTOMATICA DE REQUISITOS
echo ============================================================
echo.

:: 1. Comprobar si Python esta instalado (python o py)
set "PY_CMD="
python --version >nul 2>&1
if %errorlevel%==0 (
    set "PY_CMD=python"
) else (
    py --version >nul 2>&1
    if %errorlevel%==0 (
        set "PY_CMD=py"
    )
)

if "%PY_CMD%"=="" (
    echo [!] No se ha detectado Python en este equipo.
    echo.
    where winget >nul 2>&1
    if %errorlevel%==0 (
        echo [*] Intentando instalar Python automaticamente con Windows winget...
        echo     (Puede aparecer una ventana de permiso de Windows, pulsa SI)
        echo.
        winget install -e --id Python.Python.3.12 --accept-package-agreements --accept-source-agreements
        if %errorlevel%==0 (
            echo.
            echo [OK] Python se ha instalado correctamente.
            echo [!] IMPORTANTE: Cierra esta ventana y vuelve a hacer doble clic
            echo     en este archivo para terminar de instalar python-docx.
            echo.
            pause
            exit /b 0
        )
    )
    echo [X] No se pudo instalar Python automaticamente.
    echo     1. Descarga Python desde: https://www.python.org/downloads/
    echo     2. Durante la instalacion, marca la casilla "Add python.exe to PATH".
    echo     3. Vuelve a ejecutar este archivo.
    echo.
    start "" "https://www.python.org/downloads/"
    pause
    exit /b 1
)

echo [OK] Python detectado:
%PY_CMD% --version
echo.

:: 2. Comprobar e instalar python-docx (necesario para el Generador Word)
echo [*] Comprobando libreria 'python-docx' (Generador de Informes Word)...
%PY_CMD% -c "import docx" >nul 2>&1
if %errorlevel%==0 (
    echo [OK] 'python-docx' ya estaba instalado.
) else (
    echo [*] Descargando e instalando 'python-docx'...
    %PY_CMD% -m pip install python-docx
    if %errorlevel% neq 0 (
        echo.
        echo [X] Error al instalar 'python-docx'.
        echo     Comprueba que tienes conexion a internet o que el proxy/antivirus
        echo     no esta bloqueando pip.
        echo.
        pause
        exit /b 1
    )
    echo [OK] 'python-docx' instalado correctamente.
)

echo.
echo ============================================================
echo        TODO LISTO PARA USAR RF-TRACE
echo ============================================================
echo.

:: 3. Si main.py esta en la misma carpeta, ofrecer abrir la app
if exist "%~dp0main.py" (
    echo [*] Se ha encontrado main.py en esta carpeta.
    echo     Pulsa cualquier tecla para arrancar RF-TRACE...
    pause >nul
    cd /d "%~dp0"
    %PY_CMD% main.py
) else (
    echo [i] Coloca este archivo en la misma carpeta que main.py si quieres
    echo     que tambien abra el programa automaticamente.
    echo.
    pause
)
