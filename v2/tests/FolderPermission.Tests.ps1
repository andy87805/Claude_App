#Requires -Modules @{ ModuleName = 'Pester'; ModuleVersion = '5.0.0' }
# 資料夾權限（NTFS）測試：使用模擬的資料夾與 AD，不會讀寫任何真實的權限。

BeforeAll {
    Import-Module (Join-Path $PSScriptRoot '..' 'ADPermissionQuery.psm1') -Force -Global
    Import-Module (Join-Path $PSScriptRoot '..' 'ADManagement.psm1') -Force -Global
    function global:New-Row { param([hashtable]$H) [pscustomobject]$H }
    function global:New-PermRow { param([string]$Account, [string]$Rights = '', [string]$Action = '', [string]$Folder = '\\fs01\share\Finance', [string]$Source = '資料夾權限!2')
        [pscustomobject]@{ Source = $Source; Folder = $Folder; Account = $Account; Action = $Action; Rights = $Rights } }
    function global:Invoke-TestPlan { param($Plan, $Folder) InModuleScope ADManagement -Parameters @{ P = $Plan; F = "$Folder" } { param($P, $F) Invoke-ADChangePlan -Plan $P -Folder $F } }
    function global:Get-SafePath { param([string]$Text) InModuleScope ADManagement -Parameters @{ T = $Text } { param($T) Resolve-FolderPath $T } }
}

AfterAll { Remove-Module ADManagement, ADPermissionQuery -ErrorAction SilentlyContinue }

Describe '資料夾權限' {
    BeforeEach {
        . (Join-Path $PSScriptRoot 'TestHelpers.ps1')
        Set-ADPermissionQueryOption -NoGui -LogPath (Join-Path $TestDrive 'query.log')
        $global:Writes = New-Object System.Collections.Generic.List[string]
        $global:Finance = '\\fs01\share\Finance'
        Add-FakeFolder $global:Finance $global:FinanceRules
        Add-FakeFolder '\\fs01\share\HR' @(New-TestRule 'NT AUTHORITY\SYSTEM' 'S-1-5-18' 2032127 -Inherited $true; New-TestRule 'CORP\Finance-RO' "$($global:DomainSid)-1102" 1179817 -Inherited $true)

        foreach ($m in 'ADManagement', 'ADPermissionQuery') { Mock -ModuleName $m Get-ADObject { Get-FakeADObjectForMgmt -Identity $Identity -Filter $Filter -SearchBase $SearchBase } }
        Mock -ModuleName ADManagement Get-ADDomain { [pscustomobject]@{ DNSRoot = 'corp.local'; DistinguishedName = 'DC=corp,DC=local'; NetBIOSName = 'CORP' } }
        Mock -ModuleName ADManagement New-ADGroup {
            if ($SamAccountName -eq 'G-Fail') { throw '模擬的 AD 錯誤' }
            $global:Writes.Add('New-ADGroup')
            Add-FakeAD (New-FakeADObject group $SamAccountName $Name "CN=$Name,$Path" 'S-1-5-21-1000-2000-3000-7777')
            [pscustomobject]@{ ObjectGUID = [guid]::NewGuid().ToString(); DistinguishedName = "CN=$Name,$Path" }
        }
        # 資料夾讀寫：全部改用記憶體中的假資料
        Mock -ModuleName ADManagement Test-Path { Microsoft.PowerShell.Management\Test-Path -LiteralPath $LiteralPath }
        Mock -ModuleName ADManagement Test-Path { $global:FakeFolders.ContainsKey(([string]$LiteralPath).ToLowerInvariant()) } -ParameterFilter { "$LiteralPath" -like '\\*' -or "$LiteralPath" -match '^[A-Z]:\\' }
        Mock -ModuleName ADManagement Get-FolderSecurity { New-FakeSecurity $Path }
        Mock -ModuleName ADManagement Save-FolderSecurity { $global:Writes.Add("ACL $Path"); Save-FakeSecurity $Path $Security }
        Mock -ModuleName ADManagement ConvertTo-SidObject { $Sid }
        Mock -ModuleName ADManagement Get-SidAccountName {
            if ($global:FakeAccountNames.ContainsKey($Sid)) { return $global:FakeAccountNames[$Sid] }
            $o = Find-FakeAD $Sid; if ($o) { "CORP\$($o.sAMAccountName)" } else { '' }
        }
        Mock -ModuleName ADManagement Get-FolderItemCount { @{ Count = 1234; More = $false } }
        Mock -ModuleName ADManagement Get-ConsoleHeight { 500 }
        # 記錄畫面輸出
        $global:Lines = New-Object System.Collections.Generic.List[string]; $global:Cur = ''
        foreach ($m in 'ADManagement', 'ADPermissionQuery') {
            Mock -ModuleName $m Write-Host { if ($NoNewline) { $global:Cur += [string]$Object } else { $global:Lines.Add($global:Cur + [string]$Object); $global:Cur = '' } }
            Mock -ModuleName $m Read-Host { if ($global:Answers.Count -eq 0) { throw '測試輸入用完了：多出了沒預期的提問' }; $global:Answers.Dequeue() }
        }
        $global:Answers = New-Object System.Collections.Generic.Queue[string]
    }

    Context '擋下危險的位置' {
        It '不允許：<Path>（<Reason>）' -TestCases @(
            @{ Path = 'C:\'; Reason = '磁碟根目錄' }, @{ Path = 'D:\'; Reason = '磁碟根目錄' }, @{ Path = '\\fs01\d$'; Reason = '磁碟根目錄' }, @{ Path = '\\fs01\D$\'; Reason = '磁碟根目錄' }
            @{ Path = 'C:\Windows'; Reason = '系統資料夾' }, @{ Path = 'c:\windows\System32\config'; Reason = '系統資料夾' }, @{ Path = 'C:/Windows/Temp'; Reason = '系統資料夾' }
            @{ Path = '\\fs01\c$\Windows\System32'; Reason = '系統資料夾' }, @{ Path = 'C:\Program Files (x86)\App'; Reason = '系統資料夾' }, @{ Path = 'C:\ProgramData'; Reason = '系統資料夾' }
            @{ Path = 'D:\System Volume Information'; Reason = '系統資料夾' }, @{ Path = 'C:\PROGRA~1'; Reason = '完整名稱' }, @{ Path = 'C:\Users'; Reason = '使用者設定檔' }
            @{ Path = '\\dc01\SYSVOL\corp.local'; Reason = 'SYSVOL' }, @{ Path = '\\dc01\netlogon'; Reason = 'SYSVOL' }, @{ Path = '\\fs01\ADMIN$'; Reason = '系統管理共用' }
            @{ Path = 'C:\Data\..\Windows'; Reason = '不正確' }, @{ Path = 'C:\Windows.'; Reason = '不正確' }, @{ Path = 'C:\Windows \System32'; Reason = '不正確' }
            @{ Path = '\\?\C:\Windows'; Reason = '不支援' }, @{ Path = '\\.\C:\Data'; Reason = '不支援' }, @{ Path = 'C:Windows'; Reason = '完整路徑' }, @{ Path = '財務部'; Reason = '完整路徑' }
            @{ Path = '\\fs01'; Reason = '共用資料夾' }, @{ Path = 'C:\Data\a:b'; Reason = '不允許的字元' }, @{ Path = 'C:\Data\*'; Reason = '不允許的字元' }, @{ Path = ''; Reason = '沒有填' }
        ) {
            (Get-SafePath $Path).Error | Should -Match ([regex]::Escape($Reason))
        }
        It '允許：<Path> → <Expected>' -TestCases @(
            @{ Path = '"\\fs01\share\財務部\"'; Expected = '\\fs01\share\財務部' }, @{ Path = '\\fs01\share'; Expected = '\\fs01\share' }, @{ Path = 'd:/Data/HR'; Expected = 'D:\Data\HR' }
            @{ Path = '\\fs01\d$\Data'; Expected = '\\fs01\d$\Data' }, @{ Path = 'C:\Users\Public\Share'; Expected = 'C:\Users\Public\Share' }, @{ Path = 'D:\WindowsApps備份'; Expected = 'D:\WindowsApps備份' }
        ) {
            $r = Get-SafePath $Path
            $r.Error | Should -Be ''
            $r.Path | Should -Be $Expected
        }
        It '網路磁碟機會換成實際的共用路徑再檢查' {
            Mock -ModuleName ADManagement Get-DriveUncRoot { if ($Letter -eq 'Z') { '\\dc01\SYSVOL' } elseif ($Letter -eq 'Y') { '\\fs01\share' } else { '' } }
            (Get-SafePath 'Z:\corp.local').Error | Should -Match 'SYSVOL'
            (Get-SafePath 'Y:\Finance').Path | Should -Be '\\fs01\share\Finance'
            (Get-SafePath 'Y:\').Path | Should -Be '\\fs01\share'
        }
    }

    Context '預覽' {
        It '依目前的權限判斷 新增 / 變更 / 移除 / 略過' {
            $p = New-ChangePlan -PermissionRows @(
                New-PermRow 'Finance-RO' '修改'
                New-PermRow 'carol' '讀取'
                New-PermRow 'Finance-RW' -Action '移除'
                New-PermRow 'jdoe' '讀取'
                New-PermRow 'dave' -Action '移除'
            )
            $p.Action | Should -Be @('變更權限', '新增權限', '移除權限', '變更權限', '移除權限')
            $p.Status | Should -Be @('將執行', '將執行', '將執行', '將執行', '略過')
            $p[0].Detail | Should -Be '帳戶：Finance-RO（群組）；權限：讀取和執行 → 修改'
            $p[3].Detail | Should -Match '；權限：讀取（只有此資料夾） → 讀取和執行（此資料夾、子資料夾及檔案）'
            $global:Writes.Count | Should -Be 0
        }
        It '已經有相同權限時略過；一列可填多個帳戶' {
            $p = New-ChangePlan -PermissionRows @(New-PermRow 'Finance-RW; Finance-RO' '修改')
            $p.Status | Should -Be @('略過', '將執行')
            $p[0].Reason | Should -Match '已經有「修改」權限'
        }
        It '不允許變更 SYSTEM 和 Administrators' {
            $p = New-ChangePlan -PermissionRows @(New-PermRow 'BUILTIN\Administrators' -Action '移除'; New-PermRow 'NT AUTHORITY\SYSTEM' -Action '移除'; New-PermRow 'S-1-5-18' -Action '移除')
            $p.Status | Should -Be @('錯誤', '錯誤', '錯誤')
            $p[0].Reason | Should -Match '不允許變更 Administrators'
            $p[1].Reason | Should -Match '不允許變更 SYSTEM'
        }
        It '繼承來的權限不能在這裡移除；已繼承足夠的權限時不重複設定；繼承不足時可以新增' {
            $hr = '\\fs01\share\HR'
            (New-ChangePlan -PermissionRows @(New-PermRow 'Finance-RO' -Action '移除' -Folder $hr))[0].Reason | Should -Match '從上層資料夾繼承'
            $s = (New-ChangePlan -PermissionRows @(New-PermRow 'Finance-RO' '讀取' -Folder $hr))[0]
            $s.Status | Should -Be '略過'; $s.Reason | Should -Match '已經從上層繼承'
            (New-ChangePlan -PermissionRows @(New-PermRow 'Finance-RO' '修改' -Folder $hr))[0].Status | Should -Be '將執行'
        }
        It '另有拒絕項目、全網域群組、繼承的權限較大時提醒' {
            (New-ChangePlan -PermissionRows @(New-PermRow 'Interns' '讀取'))[0].Reason | Should -Match '拒絕優先於允許'
            (New-ChangePlan -PermissionRows @(New-PermRow 'Domain Users' '讀取'))[0].Reason | Should -Match '所有人'
            Add-FakeFolder '\\fs01\share\Mix' @(New-TestRule '' "$($global:DomainSid)-1102" 2032127 -Inherited $true; New-TestRule '' "$($global:DomainSid)-1102" 1245631)
            (New-ChangePlan -PermissionRows @(New-PermRow 'Finance-RO' '讀取' -Folder '\\fs01\share\Mix'))[0].Reason | Should -Match '從上層繼承的「完全控制」仍然有效'
        }
        It '伺服器本機帳戶不會誤認成同名的 AD 帳號' {
            $p = New-ChangePlan -PermissionRows @(New-PermRow 'FS01\jdoe' -Action '移除'; New-PermRow 'FS01\jdoe' '修改' -Folder '\\fs01\share\HR')
            $p[0].Data.AccountSid | Should -Be 'S-1-5-21-7-8-9-1001'
            $p[1].Status | Should -Be '錯誤'; $p[1].Reason | Should -Match '不是目前的網域'
            (New-ChangePlan -PermissionRows @(New-PermRow 'CORP\jdoe' '修改'))[0].Data.AccountSid | Should -Be "$($global:DomainSid)-1205"
        }
        It '已刪除帳戶留下的項目可以用 SID 移除，但不能用 SID 新增' {
            $orphan = "$($global:DomainSid)-9999"
            $p = New-ChangePlan -PermissionRows @(New-PermRow $orphan -Action '移除'; New-PermRow $orphan '讀取' -Folder '\\fs01\share\HR')
            $p[0].Status | Should -Be '將執行'; $p[0].Detail | Should -Match '已刪除的帳戶'
            $p[1].Status | Should -Be '錯誤'
        }
        It '填錯時說明原因；同一個資料夾與帳戶重複時擋下' {
            $p = New-ChangePlan -PermissionRows @(
                New-PermRow 'nobody' '讀取'; New-PermRow 'carol' '超級權限'; New-PermRow 'carol'; New-PermRow 'alice' '讀取' -Action '複製'
                New-PermRow 'alice' '讀取' -Folder '\\fs01\share\Nope'; New-PermRow '' '讀取'
                New-PermRow 'bob' '讀取' -Source 'A'; New-PermRow 'BOB' '修改' -Folder '\\FS01\Share\finance\' -Source 'B'
            )
            $p.Status | Should -Be @('錯誤', '錯誤', '錯誤', '錯誤', '錯誤', '錯誤', '將執行', '錯誤')
            $p[0].Reason | Should -Match '找不到帳戶：nobody'
            $p[1].Reason | Should -Match '「超級權限」無法辨識'
            $p[2].Reason | Should -Match '沒有填權限'
            $p[3].Reason | Should -Match '「複製」無法辨識'
            $p[4].Reason | Should -Match '找不到資料夾'
            $p[5].Reason | Should -Match '沒有填帳戶'
            $p[7].Reason | Should -Match '與 A 重複'
        }
        It '不能移除資料夾上唯一的權限；發佈群組不能設定權限' {
            Add-FakeFolder '\\fs01\share\One' @(New-TestRule '' "$($global:DomainSid)-1102" 1245631) -Protected $true
            (New-ChangePlan -PermissionRows @(New-PermRow 'Finance-RO' -Action '移除' -Folder '\\fs01\share\One'))[0].Reason | Should -Match '所有人都不能使用'
            (Find-FakeAD 'VPN-Users') | Add-Member groupType 2
            (New-ChangePlan -PermissionRows @(New-PermRow 'VPN-Users' '讀取'))[0].Reason | Should -Match '發佈群組'
        }
        It '變更清單依資料夾歸類，顯示 原本 → 變更後 與底下的檔案數' {
            Mock -ModuleName ADManagement Get-FolderItemCount { @{ Count = 5000; More = $true } } -ParameterFilter { $Path -like '*HR' }
            $p = New-ChangePlan -PermissionRows @(New-PermRow 'Finance-RO' '修改'; New-PermRow 'carol' '讀取' -Folder '\\fs01\share\HR'; New-PermRow 'Finance-RW' -Action '移除'; New-PermRow 'nobody' '讀取')
            InModuleScope ADManagement -Parameters @{ P = $p } { param($P) Show-PlanDiff -Plan $P }
            $t = $global:Lines -join "`n"
            $t | Should -Match '■ 資料夾權限（3 筆）'
            $t | Should -Match '資料夾 \\\\fs01\\share\\Finance　底下 1,234 個檔案與子資料夾\n    → Finance-RO（群組）：讀取和執行 → 修改  \[資料夾權限!2\]\n    - Finance-RW（群組）：修改'
            $t | Should -Match '底下超過 5,000 個檔案與子資料夾，執行可能需要一段時間\n    \+ carol（使用者）：讀取和執行'
            $t | Should -Match '錯誤  新增權限 \\\\fs01\\share\\Finance ← nobody：找不到帳戶'
        }
    }

    Context '執行與還原' {
        It '同一個資料夾合併成一次寫入；其他帳戶、拒絕項目、繼承項目都不變；還原後完全相同' {
            $before = Get-FakeFolderText $global:Finance
            $inherited = @($global:FakeFolders[$global:Finance.ToLowerInvariant()].Rules | Where-Object Inherited).Count
            $p = New-ChangePlan -PermissionRows @(New-PermRow 'Finance-RO' '修改'; New-PermRow 'carol' '讀取'; New-PermRow 'Finance-RW' -Action '移除')
            $res = Invoke-TestPlan $p $TestDrive
            $res.Items.Result | Should -Be @('成功', '成功', '成功')
            $global:Writes | Should -Be @("ACL $($global:Finance)")
            $after = Get-FakeFolderText $global:Finance
            $after | Should -Contain 'Finance-RO=1245631'
            $after | Should -Contain 'carol=1179817'
            $after | Should -Contain 'Interns=-278'
            ($after -join ',') | Should -Not -Match 'Finance-RW|Finance-RO=1179817'
            @($global:FakeFolders[$global:Finance.ToLowerInvariant()].Rules | Where-Object Inherited).Count | Should -Be $inherited

            # 備份：記錄修改前的權限；還原清單：預覽 → 執行 → 和原本相同
            (Import-Csv -LiteralPath $res.BackupPath).'SDDL 備份' | Should -Be 'D:(FAKE-SDDL)'
            $undo = New-UndoPlan -Path $res.UndoPath
            $undo[0].Action | Should -Be '還原權限'
            InModuleScope ADManagement -Parameters @{ P = $undo } { param($P) Show-PlanDiff -Plan $P }
            ($global:Lines -join "`n") | Should -Match '→ Finance-RO（群組）：修改 → 讀取和執行'
            (Invoke-TestPlan $undo $TestDrive).Items.Result | Should -Be '成功'
            Get-FakeFolderText $global:Finance | Should -Be $before
            (New-UndoPlan -Path $res.BackupPath)[0].Status | Should -Be '略過'
        }
        It '預覽之後權限被別人改過：不執行' {
            $p = New-ChangePlan -PermissionRows @(New-PermRow 'Finance-RO' '修改')
            Add-FakeFolder $global:Finance @(New-TestRule '' "$($global:DomainSid)-1102" 1179817; New-TestRule '' "$($global:DomainSid)-1203" 1179817)
            $res = Invoke-TestPlan $p $TestDrive
            $res.Items[0].Result | Should -Be '失敗'
            $res.Items[0].Message | Should -Match '重新預覽'
            $global:Writes.Count | Should -Be 0
            $res.UndoPath | Should -BeNullOrEmpty
        }
        It '備份失敗時不修改任何資料夾' {
            Mock -ModuleName ADManagement Save-UndoFile { throw '磁碟已滿' }
            $p = New-ChangePlan -PermissionRows @(New-PermRow 'Finance-RO' '修改')
            $res = Invoke-TestPlan $p $TestDrive
            $res.Items[0].Message | Should -Match '無法儲存權限備份.*磁碟已滿'
            $global:Writes.Count | Should -Be 0
        }
        It '同一秒內連續執行時，備份與還原清單不會互相覆蓋' {
            Mock -ModuleName ADManagement Get-Date { if ($Format -eq 'yyyyMMdd_HHmmss') { '20260101_080000' } else { '2026-01-01 08:00:00' } } -ParameterFilter { $Format }
            Mock -ModuleName ADManagement Get-Date { [datetime]'2026-01-01 08:00:00' }
            $a = Invoke-TestPlan (New-ChangePlan -PermissionRows @(New-PermRow 'Finance-RO' '修改')) $TestDrive
            $b = Invoke-TestPlan (New-ChangePlan -PermissionRows @(New-PermRow 'Finance-RO' '完全控制')) $TestDrive
            $b.BackupPath | Should -Not -Be $a.BackupPath
            $b.UndoPath | Should -Not -Be $a.UndoPath
            (Import-Csv -LiteralPath $a.BackupPath).'原本的權限' | Should -Match '1102\|Allow\|1179817'
        }
        It '寫入被拒：說明原因，其他資料夾照常執行' {
            Mock -ModuleName ADManagement Save-FolderSecurity { throw (New-Object System.UnauthorizedAccessException('x')) } -ParameterFilter { $Path -like '*Finance' }
            $p = New-ChangePlan -PermissionRows @(New-PermRow 'Finance-RO' '修改'; New-PermRow 'carol' '讀取' -Folder '\\fs01\share\HR')
            $res = Invoke-TestPlan $p $TestDrive
            $res.Items.Result | Should -Be @('失敗', '成功')
            $res.Items[0].Message | Should -Match '存取被拒'
            @(Import-Csv -LiteralPath $res.UndoPath).'對象' | Should -Be '\\fs01\share\HR'
        }
        It '寫入到一半失敗、資料夾已改變時，仍列入還原清單' {
            Mock -ModuleName ADManagement Save-FolderSecurity { Save-FakeSecurity $Path $Security; throw (New-Object System.UnauthorizedAccessException('x')) }
            $res = Invoke-TestPlan (New-ChangePlan -PermissionRows @(New-PermRow 'Finance-RO' '修改')) $TestDrive
            $res.Items[0].Message | Should -Match '已列入還原清單'
            $res.UndoPath | Should -Not -BeNullOrEmpty
        }
        It '這次新增的群組可以同時設定權限；群組建立失敗時不會設定權限' {
            $g = { param($n) New-Row @{ Source = '群組!2'; Name = $n; Path = 'Groups' } }
            $p = New-ChangePlan -GroupRows @((& $g 'G-New'), (& $g 'G-Fail')) -PermissionRows @(New-PermRow 'G-New' '修改'; New-PermRow 'G-Fail' '讀取')
            @($p | Where-Object Action -eq '新增權限').Status | Should -Be @('將執行', '將執行')
            $res = Invoke-TestPlan $p $TestDrive
            $global:Writes | Should -Be @('New-ADGroup', "ACL $($global:Finance)")
            Get-FakeFolderText $global:Finance | Should -Contain 'G-New=1245631'
            $perm = @($res.Items | Where-Object Action -eq '新增權限')
            $perm.Result | Should -Be @('成功', '失敗')
            $perm[1].Message | Should -Match '找不到帳戶「G-Fail」'
            # 還原順序：先還原權限，再刪除群組
            @(Import-Csv -LiteralPath $res.UndoPath).'動作' | Should -Be @('還原權限', '刪除群組')
        }
        It '還原時：之後又被改過會提醒；中斷繼承設定改變、檔案損壞、系統資料夾會擋下' {
            $res = Invoke-TestPlan (New-ChangePlan -PermissionRows @(New-PermRow 'Finance-RO' '修改')) $TestDrive
            $f = $global:FakeFolders[$global:Finance.ToLowerInvariant()]
            $f.Rules += New-TestRule '' "$($global:DomainSid)-1203" 1179817
            $u = New-UndoPlan -Path $res.UndoPath
            $u[0].Status | Should -Be '將執行'; $u[0].Reason | Should -Match '又被改過'
            $f.Protected = $true
            (New-UndoPlan -Path $res.UndoPath)[0].Reason | Should -Match '中斷繼承'
            $csv = Import-Csv -LiteralPath $res.UndoPath
            $bad = Join-Path $TestDrive 'bad.csv'
            $csv.'原本的權限' = 'P0;亂寫'; $csv | Export-Csv $bad -Encoding utf8; (New-UndoPlan -Path $bad)[0].Reason | Should -Match '格式不正確'
            $csv.'對象' = 'C:\Windows'; $csv | Export-Csv $bad -Encoding utf8; (New-UndoPlan -Path $bad)[0].Reason | Should -Match '系統資料夾'
        }
    }

    Context '操作畫面' {
        It '[9] 修改資料夾權限：小寫 yes 不執行，大寫 YES 才執行，並顯示備份與還原清單位置' {
            Mock -ModuleName ADManagement Get-DefaultExportFolder { "$TestDrive" }
            '9', '\\fs01\share\Finance', '1', 'Finance-RO', '2', 'X', 'yes', 'X', 'YES', 'Q' | ForEach-Object { $global:Answers.Enqueue($_) }
            Mock -ModuleName ADManagement Test-ADModuleAvailable { $true }
            Start-ADManagement
            $global:Answers.Count | Should -Be 0
            $global:Writes.Count | Should -Be 1
            $t = $global:Lines -join "`n"
            $t | Should -Match '預覽，尚未修改資料夾權限'
            $t | Should -Match '已取消，沒有修改資料夾權限'
            $t | Should -Match '即將修改資料夾權限：變更權限 1 筆'
            $t | Should -Match '修改前的權限備份：'
            $t | Should -Match '還原清單：'
            $t.IndexOf('已取消') | Should -BeLessThan $t.IndexOf('執行結果')
        }
        It '[9] 移除：用編號挑選；SYSTEM、Administrators、繼承與拒絕的項目沒有編號' {
            '\\fs01\share\Finance', '2', '1', 'B' | ForEach-Object { $global:Answers.Enqueue($_) }
            InModuleScope ADManagement { Invoke-PermissionForm }
            $t = $global:Lines -join "`n"
            $t | Should -Match '  1    Finance-RW（群組）\s+修改\s+直接設定'
            $t | Should -Match '(?m)^  5    FS01\\jdoe'
            $t | Should -Match '(?m)^       Interns（群組）\s+拒絕'
            $t | Should -Match '(?m)^       BUILTIN\\Administrators\s+完全控制\s+繼承'
            $t | Should -Match '- Finance-RW（群組）：修改'
            $global:Writes.Count | Should -Be 0
        }
        It '[9] 輸入系統資料夾時直接擋下' {
            $global:Answers.Enqueue('C:\Windows')
            InModuleScope ADManagement { Invoke-PermissionForm }
            ($global:Lines -join "`n") | Should -Match '系統資料夾，不允許修改權限'
        }
        It 'Excel 匯入「資料夾權限」工作表：欄位名稱對照與預覽' {
            $x = Join-Path $TestDrive 'perm.xlsx'
            InModuleScope ADManagement -Parameters @{ X = $x } { param($X) New-XlsxWorkbook -Path $X -Sheets @(@{ Name = '資料夾權限'; Header = @('資料夾*', '帳戶*', '動作', '權限'); Widths = @(10, 10, 10, 10)
                        Rows = @(, @('\\fs01\share\Finance', 'Finance-RO', '變更', '修改')) }) }
            $x, 'B' | ForEach-Object { $global:Answers.Enqueue($_) }
            InModuleScope ADManagement { Invoke-ImportMenu }
            $t = $global:Lines -join "`n"
            $t | Should -Match '工作表「資料夾權限」：1 列'
            $t | Should -Match '→ Finance-RO（群組）：讀取和執行 → 修改'
            $global:Writes.Count | Should -Be 0
        }
    }

    It '計算底下項目數：到上限就停止' {
        $d = Join-Path $TestDrive 'count'; New-Item -ItemType Directory "$d/sub" -Force | Out-Null
        1..4 | ForEach-Object { Set-Content "$d/f$_.txt" 'x'; Set-Content "$d/sub/g$_.txt" 'x' }
        # BeforeEach 已經 Mock 這個函式，因此直接從程式碼取出原本的內容執行
        $src = [System.Management.Automation.Language.Parser]::ParseFile((Resolve-Path (Join-Path $PSScriptRoot '..' 'ADManagement.psm1')), [ref]$null, [ref]$null)
        $fn = $src.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-FolderItemCount' }, $true)
        $real = [scriptblock]::Create($fn.Body.Extent.Text.Trim().TrimStart('{').TrimEnd('}'))
        $r = & $real -Path $d
        $r.Count | Should -Be 9; $r.More | Should -BeFalse
        (& $real -Path $d -Limit 5).More | Should -BeTrue
    }
}
