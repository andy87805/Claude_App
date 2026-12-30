param([switch]$Elevated)   # 內部使用：標記已經提權過，不用自己填

# ==================== 設定區（請改成你的路徑） ====================
$Ps1Path    = 'D:\Setup\install.ps1'        # 步驟 1：要用管理員執行的 ps1
$SourceDir  = 'D:\Setup\Files'              # 步驟 2：來源資料夾
$CopyItems  = 'file1.exe', 'file2.ini', 'data'   #   來源資料夾內的兩個檔案 + 一個資料夾
$TargetDir  = 'C:\MyApp'                    #         複製到這裡（不存在會自動建立）
$TaskXml    = 'D:\Setup\task.xml'           # 步驟 3：排程 XML
$TaskName   = 'MyTask'                      #         匯入後的排程名稱
# =================================================================

$ErrorActionPreference = 'Stop'

# 不是管理員就用管理員身分重新開啟自己
$identity = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $identity.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    if ($Elevated) {
        Write-Host '無法取得管理員權限，請改用系統管理員帳號執行。' -ForegroundColor Red
        Read-Host '按 Enter 關閉'
        exit 1
    }
    Start-Process powershell.exe -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Elevated"
    exit
}

$exitCode = 0
try {
    Write-Host "[1/4] 執行 $Ps1Path" -ForegroundColor Cyan
    Set-Location -LiteralPath (Split-Path $Ps1Path)
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Ps1Path
    if ($LASTEXITCODE -ne 0) { throw "ps1 執行失敗，結束代碼 $LASTEXITCODE" }

    Write-Host "[2/4] 複製檔案到 $TargetDir" -ForegroundColor Cyan
    New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
    foreach ($item in $CopyItems) {
        Copy-Item -LiteralPath (Join-Path $SourceDir $item) -Destination $TargetDir -Recurse -Force
        Write-Host "      $item"
    }

    Write-Host "[3/4] 匯入排程 $TaskName" -ForegroundColor Cyan
    # 去掉 XML 開頭的編碼宣告，避免 UTF-8 的檔案匯入時出現編碼錯誤
    $xml = [IO.File]::ReadAllText($TaskXml) -replace '^\s*<\?xml[^>]*\?>', ''
    Register-ScheduledTask -TaskName $TaskName -Xml $xml -Force | Out-Null

    Write-Host "[4/4] 執行排程 $TaskName" -ForegroundColor Cyan
    Start-ScheduledTask -TaskName $TaskName

    Write-Host '全部完成，排程已啟動。' -ForegroundColor Green
}
catch {
    Write-Host "失敗，後續步驟已停止：$($_.Exception.Message)" -ForegroundColor Red
    $exitCode = 1
}

Read-Host '按 Enter 關閉'
exit $exitCode
