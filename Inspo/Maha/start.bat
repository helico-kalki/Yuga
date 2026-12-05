@echo off
setlocal
set "APP_DIR=%~dp0"
set "APP_EXE=%APP_DIR%build\windows\x64\runner\Release\maha.exe"
set "FLUTTER_DLL=%APP_DIR%build\windows\x64\runner\Release\flutter_windows.dll"
set "APP_DATA=%APP_DIR%build\windows\x64\runner\Release\data\flutter_assets"
set "IS_ELEVATED_RETRY=0"
if /i "%~1"=="--elevated" set "IS_ELEVATED_RETRY=1"

where flutter >nul 2>nul
if errorlevel 1 (
  echo Flutter was not found in PATH.
  echo Install Flutter and add its bin folder to PATH, then run this file again.
  pause
  exit /b 1
)

echo Updating dependencies and building the latest Maha for Windows...
echo The first build may take a few minutes.
set "BUILD_LOG=%TEMP%\maha_build_%RANDOM%.log"
pushd "%APP_DIR%"
call flutter pub get
if errorlevel 1 goto dependency_failed
call flutter build windows --release > "%BUILD_LOG%" 2>&1
set "BUILD_EXIT=%ERRORLEVEL%"
type "%BUILD_LOG%"
if not "%BUILD_EXIT%"=="0" goto build_failed
popd

if not exist "%APP_EXE%" goto missing_output
if not exist "%FLUTTER_DLL%" goto missing_output
if not exist "%APP_DATA%" goto missing_output

echo Starting Maha...
start "Maha" "%APP_EXE%"
exit /b 0

:dependency_failed
popd
echo Flutter could not resolve the app dependencies. Check the output above.
pause
exit /b 1

:build_failed
popd
findstr /i /c:"Building with plugins requires symlink support" "%BUILD_LOG%" >nul
if errorlevel 1 goto build_failed_other
if "%IS_ELEVATED_RETRY%"=="1" goto build_failed_elevated

echo.
echo Windows requires permission to create symlinks for this build.
echo Requesting Administrator permission to retry the build...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$batch = $env:APP_DIR + 'start.bat'; Start-Process -FilePath $batch -ArgumentList '--elevated' -Verb RunAs"
if errorlevel 1 goto elevation_failed
echo Approve the Windows permission prompt to finish building and launch the app.
exit /b 0

:build_failed_elevated
echo.
echo The elevated build still cannot create symlinks.
echo Enable Windows Developer Mode in Settings, then run start.bat again.
pause
exit /b 1

:build_failed_other
echo.
echo Flutter could not build the Windows app. Check the output above for details.
pause
exit /b 1

:elevation_failed
echo.
echo Administrator permission was not granted.
echo Enable Windows Developer Mode in Settings, then run start.bat again.
pause
exit /b 1

:missing_output
echo.
echo Build completed, but required app files are missing from:
echo "%APP_DIR%build\windows\x64\runner\Release"
pause
exit /b 1
