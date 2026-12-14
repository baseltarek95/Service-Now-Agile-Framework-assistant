@echo off
setlocal EnableExtensions EnableDelayedExpansion
cd /d "%~dp0"

rem Node.js version used when it has to be downloaded (portable, no installer, no admin rights).
set "NODE_VER=v24.11.1"
set "BAF_NODE_DIR=%LOCALAPPDATA%\baf-node"
set "NODE_EXE="

rem 1. Node.js already installed?
for /f "delims=" %%i in ('where node 2^>nul') do if not defined NODE_EXE set "NODE_EXE=%%i"

rem 2. Portable Node.js from an earlier setup run?
if not defined NODE_EXE if exist "%BAF_NODE_DIR%\node.exe" set "NODE_EXE=%BAF_NODE_DIR%\node.exe"

rem 3. Download a portable copy.
if not defined NODE_EXE (
  call :download_node
  if errorlevel 1 goto :fail_node
  set "NODE_EXE=%BAF_NODE_DIR%\node.exe"
)

echo Using Node.js: "!NODE_EXE!"
echo.
"!NODE_EXE!" "%~dp0scripts\setup.mjs"
goto :end

:download_node
set "ARCH=x64"
if /i "%PROCESSOR_ARCHITECTURE%"=="ARM64" set "ARCH=arm64"
set "PKG=node-%NODE_VER%-win-%ARCH%"
set "BASE=https://nodejs.org/dist/%NODE_VER%"
set "TMPD=%TEMP%\baf-node-%RANDOM%%RANDOM%"
echo Node.js was not found on this computer.
echo Downloading a portable copy into %BAF_NODE_DIR%
echo (no installer and no admin rights needed, about 30 MB)...
echo.
mkdir "%TMPD%" || exit /b 1
curl -fL --progress-bar -o "%TMPD%\%PKG%.zip" "%BASE%/%PKG%.zip"
if errorlevel 1 (echo Download failed. & exit /b 1)
curl -fsSL -o "%TMPD%\SHASUMS256.txt" "%BASE%/SHASUMS256.txt"
if errorlevel 1 (echo Could not download the checksum file. & exit /b 1)

rem Verify the download against the official SHA-256 checksum.
set "EXPECTED="
for /f "usebackq tokens=1,2" %%a in ("%TMPD%\SHASUMS256.txt") do if "%%b"=="%PKG%.zip" set "EXPECTED=%%a"
set "ACTUAL="
for /f "skip=1 delims=" %%h in ('certutil -hashfile "%TMPD%\%PKG%.zip" SHA256') do if not defined ACTUAL set "ACTUAL=%%h"
set "ACTUAL=!ACTUAL: =!"
if not defined EXPECTED (echo Checksum not found for %PKG%.zip. & exit /b 1)
if /i not "!EXPECTED!"=="!ACTUAL!" (echo Checksum mismatch: the download was not trusted and was removed. & rmdir /s /q "%TMPD%" & exit /b 1)
echo Checksum OK.

tar -xf "%TMPD%\%PKG%.zip" -C "%TMPD%"
if errorlevel 1 (echo Could not extract Node.js. & exit /b 1)
if exist "%BAF_NODE_DIR%" rmdir /s /q "%BAF_NODE_DIR%"
robocopy "%TMPD%\%PKG%" "%BAF_NODE_DIR%" /E /MOVE /NFL /NDL /NJH /NJS /NP >nul
rmdir /s /q "%TMPD%" 2>nul
if not exist "%BAF_NODE_DIR%\node.exe" (echo Could not install portable Node.js. & exit /b 1)
echo Portable Node.js ready.
echo.
exit /b 0

:fail_node
echo.
echo Could not get Node.js automatically (the network may block nodejs.org).
echo Install the LTS version from https://nodejs.org or ask IT, then double-click setup.cmd again.

:end
echo.
pause
