#Requires -Version 5.1
<#
.SYNOPSIS
    AD 權限查詢與管理工具的啟動腳本　版本：v2

.DESCRIPTION
    載入查詢模組（ADPermissionQuery.psm1，唯讀）與管理模組（ADManagement.psm1，會修改 AD 與資料夾權限），然後開啟選單。
      - 同一個資料夾有 ADManagement.psm1 時：先顯示「[1] 查詢（唯讀） / [2] 管理（會修改 AD 與資料夾權限）」的上層選單。
      - 沒有 ADManagement.psm1（或加了 -QueryOnly）時：只開啟查詢功能，並說明找不到管理模組的原因。
    管理功能的每個動作都會先預覽（dry run），確認後輸入 YES 才會修改 AD 或資料夾權限。
    完整說明請看同資料夾的 README.md。

    ■ 本檔的處理流程
      1. 參數                 ：見下方 .PARAMETER
      2. 決定工具資料夾        ：找出模組檔所在的資料夾
      3. Get-TextEncodingName ：判斷模組檔是用哪一種編碼存檔
      4. Read-ModuleSource    ：用正確的編碼讀取模組檔，去掉多餘的 BOM
      5. Import-ToolModule    ：先檢查模組語法，沒問題才載入
      6. 載入模組並套用參數設定
      7. 開啟選單
      8. 結束代碼（給 AD工具.cmd 判斷要不要讓視窗停住）

    ■ 關於檔案編碼
      本檔存成「UTF-8 with BOM」，Windows PowerShell 5.1 才能正確讀取中文。
      雙擊 AD工具.cmd 時，啟動檔會自己用 UTF-8 讀取本檔並去掉多餘的 BOM 再執行，
      所以就算本檔被另存、BOM 重複，雙擊仍然可以正常啟動。

.PARAMETER Path
    啟動後直接查詢這個資料夾路徑的權限（查完回到選單）。不指定時從選單開始。

.PARAMETER Server
    指定要查詢的網域控制站或網域，例如 dc01.corp.local。不指定時自動尋找。

.PARAMETER InactiveDays
    超過幾天沒有登入，就標示為「久未登入」。預設 90 天。

.PARAMETER LogPath
    查詢紀錄檔的位置。預設 %LOCALAPPDATA%\ADPermissionQuery\query.log

.PARAMETER NoLog
    不寫查詢紀錄。

.PARAMETER NoGui
    不開 Out-GridView 視窗，全部用文字選單（適合 Server Core、遠端工作階段）。

.PARAMETER QueryOnly
    只載入查詢功能（唯讀），即使資料夾中有 ADManagement.psm1。

.EXAMPLE
    .\Start-ADPermissionQuery.ps1

.EXAMPLE
    .\Start-ADPermissionQuery.ps1 -Path '\\fileserver\share\財務部' -InactiveDays 60
#>
# ---------------------------------------------------------------------------
# 1. 參數
# ---------------------------------------------------------------------------
[CmdletBinding()]
param(
    [string]$Path,
    [string]$Server,
    [ValidateRange(1, 3650)][int]$InactiveDays = 90,
    [string]$LogPath,
    [switch]$NoLog,
    [switch]$NoGui,
    [switch]$QueryOnly
)

# 個別錯誤不中斷整個程式（每個功能都有自己的錯誤處理與說明）
$ErrorActionPreference = 'Continue'

# ---------------------------------------------------------------------------
# 2. 決定工具資料夾（模組檔要放在這裡）
#    - 直接執行本檔時：就是本檔所在的資料夾（$PSScriptRoot）
#    - 雙擊 AD工具.cmd 時：本檔是被讀成文字再執行的，沒有 $PSScriptRoot，
#      改用 AD工具.cmd 設定的環境變數 AD_TOOL_ROOT
# ---------------------------------------------------------------------------
$toolRoot = $PSScriptRoot
if (-not $toolRoot -and $env:AD_TOOL_ROOT) { $toolRoot = $env:AD_TOOL_ROOT.TrimEnd('\', '/') }
if (-not $toolRoot) { $toolRoot = (Get-Location).Path }

# ---------------------------------------------------------------------------
# 3. 判斷檔案編碼
# ---------------------------------------------------------------------------
function Get-TextEncodingName {
    <#
        判斷模組檔是用哪一種編碼存檔：
          - 開頭有 BOM：UTF-8、UTF-16LE、UTF-16BE（例如 Windows PowerShell 5.1 的「> 檔案」、Out-File，或記事本的「Unicode」）
          - 沒有 BOM：看 0x00 位元組的分布判斷是不是 UTF-16；再試試是不是正確的 UTF-8
          - 都不是：當成系統的 ANSI 編碼（繁體中文 Windows 是 Big5，例如記事本選「ANSI」存檔）
        參數 Bytes：檔案的位元組
        回傳：'utf8'、'utf16le'、'utf16be' 或 'ansi'
    #>
    param([byte[]]$Bytes)
    $n = $Bytes.Length
    if ($n -ge 3 -and $Bytes[0] -eq 0xEF -and $Bytes[1] -eq 0xBB -and $Bytes[2] -eq 0xBF) { return 'utf8' }
    if ($n -ge 2 -and $Bytes[0] -eq 0xFF -and $Bytes[1] -eq 0xFE) { return 'utf16le' }
    if ($n -ge 2 -and $Bytes[0] -eq 0xFE -and $Bytes[1] -eq 0xFF) { return 'utf16be' }

    # 沒有 BOM：UTF-16 的英文字元每個都帶一個 0x00 位元組，0x00 集中在奇數或偶數位置
    $sample = [Math]::Min($n, 4096)
    $evenZero = 0; $oddZero = 0
    for ($i = 0; $i -lt $sample; $i++) {
        if ($Bytes[$i] -eq 0) { if ($i % 2 -eq 0) { $evenZero++ } else { $oddZero++ } }
    }
    if ($sample -gt 0) {
        if ($oddZero -gt $sample * 0.2 -and $oddZero -gt $evenZero * 4) { return 'utf16le' }
        if ($evenZero -gt $sample * 0.2 -and $evenZero -gt $oddZero * 4) { return 'utf16be' }
    }

    # 用「嚴格模式」的 UTF-8 解碼：不是正確的 UTF-8 時會丟出例外
    $strictUtf8 = New-Object System.Text.UTF8Encoding($false, $true)
    try { [void]$strictUtf8.GetString($Bytes); return 'utf8' } catch { return 'ansi' }
}

# ---------------------------------------------------------------------------
# 4. 讀取模組檔
# ---------------------------------------------------------------------------
function Read-ModuleSource {
    <#
        用判斷出的編碼讀取模組檔，並整理成可以載入的程式文字：
          - 去掉開頭重複的 BOM（例如從網頁複製貼上後，用記事本存成「UTF-8 with BOM」會多一個）
          - 去掉被轉成亂碼的 BOM（三個字元 ï»¿）
          - 有無法辨識的字元（U+FFFD）時提醒重新下載
          - 去掉 #Requires（本腳本已經宣告過）
        參數 File：模組檔路徑
        回傳：@{ Text = 程式文字; Encoding = 判斷出的編碼 }
    #>
    param([Parameter(Mandatory)][string]$File)

    $bytes = [System.IO.File]::ReadAllBytes($File)
    $fileName = Split-Path -Path $File -Leaf
    $kind = Get-TextEncodingName -Bytes $bytes
    Write-Verbose "$fileName 的編碼：$kind"
    switch ($kind) {
        'utf8'    { $text = (New-Object System.Text.UTF8Encoding($false)).GetString($bytes) }
        'utf16le' { $text = [System.Text.Encoding]::Unicode.GetString($bytes) }
        'utf16be' { $text = [System.Text.Encoding]::BigEndianUnicode.GetString($bytes) }
        default {
            $cp = [System.Globalization.CultureInfo]::CurrentCulture.TextInfo.ANSICodePage
            $text = [System.Text.Encoding]::GetEncoding($cp).GetString($bytes)
            $kind = "ansi (code page $cp)"
        }
    }

    # 去掉開頭所有的 BOM：U+FEFF，或被當成 Latin-1 顯示成 ï»¿ 的三個字元
    $mojibakeBom = [string]::new([char[]](0xEF, 0xBB, 0xBF))
    $changed = $true
    while ($changed) {
        $changed = $false
        if ($text.Length -gt 0 -and $text[0] -eq [char]0xFEFF) { $text = $text.Substring(1); $changed = $true }
        elseif ($text.StartsWith($mojibakeBom)) { $text = $text.Substring(3); $changed = $true }
    }
    if ($text.IndexOf([char]0xFFFD) -ge 0) {
        Write-Warning "$fileName 有無法辨識的字元，中文可能會顯示成亂碼。請重新下載這個檔案（見 README）。"
    }
    [pscustomobject]@{
        Text     = ($text -replace '(?m)^\s*#Requires[^\r\n]*', '')
        Encoding = $kind
    }
}

# ---------------------------------------------------------------------------
# 5. 載入模組
# ---------------------------------------------------------------------------
function Import-ToolModule {
    <#
        讀取並載入一個模組檔。載入前先檢查語法：檔案損壞時只顯示一則清楚的說明，
        不會噴出一大串剖析錯誤。
        參數 File：模組檔路徑；Name：載入後的模組名稱
        回傳：$true = 載入成功；$false = 檔案損壞，沒有載入
    #>
    param([string]$File, [string]$Name)
    $source = Read-ModuleSource -File $File
    $parseErrors = $null
    [void][System.Management.Automation.Language.Parser]::ParseInput($source.Text, [ref]$null, [ref]$parseErrors)
    if ($parseErrors -and $parseErrors.Count -gt 0) {
        $msg = ("{3} 無法正確讀取（判斷出的編碼：{0}；第 {1} 行：{2}）。" +
            "檔案可能已損壞，請重新下載（GitHub：Code > Download ZIP，或檔案頁面的「Download raw file」按鈕），" +
            "下載後不要轉檔或另存。") -f $source.Encoding, $parseErrors[0].Extent.StartLineNumber, $parseErrors[0].Message, (Split-Path $File -Leaf)
        Write-Error $msg
        return $false
    }
    # 用讀出來的文字建立模組（不直接 Import-Module 檔案，這樣不論檔案用哪種編碼存都能載入）
    New-Module -Name $Name -ScriptBlock ([scriptblock]::Create($source.Text)) | Import-Module -Force -Global
    return $true
}

# ---------------------------------------------------------------------------
# 6. 載入模組並套用參數設定
# ---------------------------------------------------------------------------
# 6-1. 查詢模組（必要）
$modulePath = Join-Path $toolRoot 'ADPermissionQuery.psm1'
if (-not (Test-Path -LiteralPath $modulePath)) {
    Write-Error "找不到 ADPermissionQuery.psm1。請把它放在和本腳本相同的資料夾：$toolRoot"
    exit 1
}

# 6-2. 有安裝 RSAT 的 ActiveDirectory 模組就先載入（沒有安裝時，選單會顯示安裝說明）
if (Get-Module -ListAvailable -Name ActiveDirectory) {
    Import-Module ActiveDirectory -ErrorAction SilentlyContinue
}

if (-not (Import-ToolModule -File $modulePath -Name 'ADPermissionQuery')) { exit 1 }

# 6-3. 管理模組（選用，會修改 AD 與資料夾權限）：檔案存在而且沒有加 -QueryOnly 時才載入
$managementPath = Join-Path $toolRoot 'ADManagement.psm1'
$withManagement = $false
if (-not $QueryOnly -and (Test-Path -LiteralPath $managementPath)) {
    $withManagement = Import-ToolModule -File $managementPath -Name 'ADManagement'
    if (-not $withManagement) { exit 1 }
}

# 6-4. 把參數套用到查詢模組（管理模組共用同一份設定）
$opt = @{ InactiveDays = $InactiveDays; NoLog = $NoLog; NoGui = $NoGui }
if ($Server)  { $opt['Server'] = $Server }
if ($LogPath) { $opt['LogPath'] = $LogPath }
Set-ADPermissionQueryOption @opt

# ---------------------------------------------------------------------------
# 7. 開啟選單
# ---------------------------------------------------------------------------
if ($withManagement) {
    # 有管理模組：上層選單「[1] 查詢（唯讀） / [2] 管理（會修改 AD 與資料夾權限）」
    Start-ADTool -Path $Path
}
elseif ($QueryOnly) {
    # 使用者指定只要查詢功能
    Start-ADPermissionQuery -Path $Path
}
else {
    # 找不到 ADManagement.psm1：說明為什麼只有查詢功能，
    # 並指出名稱相近的檔案（例如瀏覽器存成的 ADManagement.psm1.txt）
    $similar = @(Get-ChildItem -LiteralPath $toolRoot -File -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -like 'ADManagement*' } | ForEach-Object { $_.Name })
    Start-ADPermissionQuery -Path $Path -ManagementMissing -ManagementFolder $toolRoot -SimilarFiles $similar
}

# ---------------------------------------------------------------------------
# 8. 結束代碼（AD工具.cmd 遇到非 0 時會讓視窗停住，讓使用者看完訊息）
#    0 = 正常結束、1 = 模組檔缺少或損壞、2 = 沒有安裝 ActiveDirectory 模組（RSAT）
# ---------------------------------------------------------------------------
if (-not (Get-Command -Name Get-ADUser -ErrorAction SilentlyContinue)) { exit 2 }
exit 0
