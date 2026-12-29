@echo off
rem ===========================================================================
rem  Double-click this file to start the AD tool.
rem  (Chinese explanation: see README.md, section "Program structure".)
rem  - No need to change the PowerShell execution policy: -ExecutionPolicy Bypass
rem    applies only to this run and does not change any system setting.
rem  - Start-ADPermissionQuery.ps1 and the .psm1 files must be in the same folder.
rem  - The script is read as UTF-8 text (extra BOMs removed) and then run, so it
rem    still starts even if the file was re-saved and got a duplicated BOM.
rem  - Extra arguments are passed through to the script, e.g. -QueryOnly
rem  - This file must stay plain ASCII (cmd.exe does not read UTF-8 reliably).
rem ===========================================================================
setlocal
set "AD_TOOL_ROOT=%~dp0"
set "SCRIPT=%~dp0Start-ADPermissionQuery.ps1"
if not exist "%SCRIPT%" (
    echo.
    echo  [X] Cannot find Start-ADPermissionQuery.ps1 in this folder:
    echo      %~dp0
    echo      Please keep all downloaded files in the same folder.
    echo.
    pause
    exit /b 1
)
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -Command "$t = [IO.File]::ReadAllText($env:SCRIPT, [Text.Encoding]::UTF8).TrimStart([char]0xFEFF); & ([scriptblock]::Create($t)) %*; exit $LASTEXITCODE"
if errorlevel 1 (
    echo.
    pause
)
endlocal
