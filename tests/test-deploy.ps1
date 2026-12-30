# 在真的 Windows（PowerShell 5.1 + 工作排程器）上測試 deploy.ps1。會動到系統排程，只在拋棄式機器上跑。
$ErrorActionPreference = 'Continue'
$root = 'C:\t'; $work = "$root\資料 夾"
$src = Join-Path $PSScriptRoot '..\deploy.ps1'
$script:fail = 0
function Check($name, $ok, $info) {
    if ($ok) { Write-Host "PASS  $name" } else { Write-Host "FAIL  $name  [$info]"; $script:fail++ }
}
function IsAdmin { ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) }

function New-Case($name, $task, $enc = 'Unicode', $ps1Extra = 'exit 0') {
    $d = "$work\$name"
    Remove-Item $d -Recurse -Force -ErrorAction Ignore
    New-Item -ItemType Directory -Force "$d\Files\data\sub" | Out-Null
    'a' | Set-Content "$d\Files\file1.exe"; 'b' | Set-Content "$d\Files\file2.ini"; 'c' | Set-Content "$d\Files\data\sub\x.txt"
    @"
`$p = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
"admin=`$(`$p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) cwd=`$(Get-Location)" | Set-Content 'step1.txt' -Encoding UTF8
$ps1Extra
"@ | Set-Content "$d\install.ps1" -Encoding UTF8
    # 用工作排程器真的建一個排程再匯出，得到真實的 XML
    $act = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c echo ran> `"$d\ran.txt`""
    if ($task -eq 'password') {
        Register-ScheduledTask -TaskName "src-$name" -Action $act -Description '中文說明' -User 'pwuser' -Password $script:pw -Force | Out-Null
    } else {
        $pr = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount
        Register-ScheduledTask -TaskName "src-$name" -Action $act -Description '中文說明' -Principal $pr -Force | Out-Null
    }
    $xml = Export-ScheduledTask -TaskName "src-$name"
    Unregister-ScheduledTask -TaskName "src-$name" -Confirm:$false
    if ($enc -eq 'UTF8') { $xml = $xml -replace 'UTF-16', 'UTF-8' }
    $xml | Set-Content "$d\task.xml" -Encoding $enc
    $t = [IO.File]::ReadAllText($src).Replace('D:\Setup\install.ps1', "$d\install.ps1").Replace('D:\Setup\Files', "$d\Files").Replace('C:\MyApp', "$d\target").Replace('D:\Setup\task.xml', "$d\task.xml").Replace("'MyTask'", "'T-$name'")
    [IO.File]::WriteAllText("$d\deploy.ps1", $t, (New-Object Text.UTF8Encoding $true))
    $d
}
function Run($d) {
    $out = '' | powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$d\deploy.ps1" 2>&1
    $script:code = $LASTEXITCODE
    $script:text = $out | Out-String
    Write-Host ($script:text -replace '(?m)^', '    | ')
}
function Wait-For($block, $sec = 40) { for ($i = 0; $i -lt $sec; $i++) { if (& $block) { return $true }; Start-Sleep 1 }; $false }

Write-Host "PowerShell $($PSVersionTable.PSVersion) / $([Environment]::OSVersion.VersionString) / admin=$(IsAdmin) / session=$((Get-Process -Id $PID).SessionId)"
$pol = Get-ItemProperty HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System
Write-Host "EnableLUA=$($pol.EnableLUA) ConsentPromptBehaviorAdmin=$($pol.ConsentPromptBehaviorAdmin)"

foreach ($enc in 'Unicode', 'UTF8') {
    Write-Host "`n=== 完整流程（XML $enc）"
    $d = New-Case "ok$enc" 'system' $enc
    Run $d
    Check '結束代碼 0' ($code -eq 0) $code
    Check '步驟1 以管理員執行' ((Get-Content "$d\step1.txt" -Encoding UTF8) -match 'admin=True') ''
    Check '步驟2 檔案與子資料夾' ((Test-Path "$d\target\file1.exe") -and (Test-Path "$d\target\file2.ini") -and (Test-Path "$d\target\data\sub\x.txt")) ''
    $task = Get-ScheduledTask -TaskName "T-ok$enc" -ErrorAction Ignore
    Check '步驟3 排程真的存在、中文正確' ($task.Description -eq '中文說明') $task.Description
    Check '步驟4 排程真的執行了' (Wait-For { Test-Path "$d\ran.txt" }) ''
    [void](Wait-For { (Get-ScheduledTask -TaskName "T-ok$enc").State -eq 'Ready' })
    $i = Get-ScheduledTaskInfo -TaskName "T-ok$enc"
    Check '上次執行結果 0x0' ($i.LastTaskResult -eq 0) $i.LastTaskResult
}
Write-Host "`n=== 重跑一次（覆蓋既有檔案與排程）"
Remove-Item "$d\ran.txt"
Run $d
Check '重跑成功' ($code -eq 0) $code
Check '重跑後排程又執行' (Wait-For { Test-Path "$d\ran.txt" }) ''
Check '沒有多一層資料夾' (-not (Test-Path "$d\target\data\data")) ''

Write-Host "`n=== 步驟1 失敗要中止"
$d = New-Case 'fail1' 'system' 'Unicode' 'exit 3'
Run $d
Check '結束代碼 1' ($code -eq 1) $code
Check '沒有複製也沒有匯入' (-not (Test-Path "$d\target") -and -not (Get-ScheduledTask -TaskName 'T-fail1' -ErrorAction Ignore)) ''

Write-Host "`n=== 需要密碼的排程（預期在步驟3 失敗）"
$script:pw = 'Aa1!' + [guid]::NewGuid().ToString('N').Substring(0, 10)
New-LocalUser -Name pwuser -Password (ConvertTo-SecureString $pw -AsPlainText -Force) | Out-Null
$d = New-Case 'pwtask' 'password'
Write-Host "    LogonType: $(([xml](Get-Content "$d\task.xml" -Raw)).Task.Principals.Principal.LogonType)"
Run $d
Check '顯示失敗並中止' ($code -eq 1 -and $text -match '\[3/4\]' -and $text -notmatch '\[4/4\]') $code

Write-Host "`n=== 提權：從非管理員權限、用右鍵選單的指令啟動"
$d = New-Case 'uac' 'system'
@"
`$p = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
"admin=`$(`$p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator))" | Set-Content C:\t\before.txt
powershell.exe "-Command" "if((Get-ExecutionPolicy ) -ne 'AllSigned') { Set-ExecutionPolicy -Scope Process Bypass }; & '$d\deploy.ps1'"  *> C:\t\launch.log
"@ | Set-Content C:\t\launch.ps1 -Encoding UTF8
$old = @(Get-Process powershell -ErrorAction Ignore | ForEach-Object Id)
runas.exe /trustlevel:0x20000 "powershell.exe -NoProfile -ExecutionPolicy Bypass -File C:\t\launch.ps1"
[void](Wait-For { Test-Path "$d\ran.txt" } 45)
$new = @(Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.ProcessId -notin $old })
$new | ForEach-Object { Write-Host "    程序 $($_.ProcessId): $($_.CommandLine)" }
Get-Content C:\t\launch.log -ErrorAction Ignore | ForEach-Object { Write-Host "    | $_" }
Check '起點確實不是管理員' ((Get-Content C:\t\before.txt -ErrorAction Ignore) -match 'admin=False') (Get-Content C:\t\before.txt -ErrorAction Ignore)
$s1 = Get-Content "$d\step1.txt" -Encoding UTF8 -ErrorAction Ignore
Check '重新開啟後是管理員' ($s1 -match 'admin=True') $s1
Check '提權後四步驟跑完' (Test-Path "$d\ran.txt") ''
Check '沒有無限重開' ($new.Count -le 3) $new.Count
$new | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction Ignore }

Write-Host "`n失敗數：$script:fail"
exit [int]($script:fail -gt 0)
