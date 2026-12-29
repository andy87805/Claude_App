#Requires -Modules @{ ModuleName = 'Pester'; ModuleVersion = '5.0.0' }
# 管理模組安全檢查：靜態分析程式碼，確保「會修改 AD 與資料夾權限」的部分被限制在最小範圍。

BeforeAll {
    $file = Join-Path $PSScriptRoot '..' 'ADManagement.psm1'
    $script:Bytes = [System.IO.File]::ReadAllBytes($file)
    $tokens = $null; $errors = $null
    $script:Ast = [System.Management.Automation.Language.Parser]::ParseFile($file, [ref]$tokens, [ref]$errors)
    $script:ParseErrors = $errors
    $script:Commands = @($Ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.CommandAst] }, $true))

    $script:Methods = @($Ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.InvokeMemberExpressionAst] }, $true))

    function Get-ParentFunctionName {
        param($Node)
        $p = $Node.Parent
        while ($p -and $p -isnot [System.Management.Automation.Language.FunctionDefinitionAst]) { $p = $p.Parent }
        if ($p) { return $p.Name }
        return $null
    }

    # 允許的「修改 AD」指令（還原用的刪除只針對還原清單中記錄的 ObjectGUID）
    $script:AllowedChange = @('New-ADGroup', 'New-ADUser', 'Add-ADGroupMember', 'Remove-ADGroupMember', 'Move-ADObject', 'Remove-ADUser', 'Remove-ADGroup')
    $script:ChangeCommands = @($Commands | Where-Object {
            $n = $_.GetCommandName()
            $n -and $n -match '^(New|Add|Remove|Set|Move|Rename|Enable|Disable|Unlock|Clear|Reset|Restore|Grant|Revoke|Install|Uninstall)-AD'
        })
}

Describe '管理模組安全檢查' {
    It '語法正確' {
        $ParseErrors | Should -BeNullOrEmpty
    }

    It '只使用允許的修改指令（不會改密碼、改名、停用帳號、修改屬性、刪除其他物件）' {
        $names = @($ChangeCommands | ForEach-Object { $_.GetCommandName() } | Sort-Object -Unique)
        @($names | Where-Object { $_ -notin $AllowedChange }) | Should -BeNullOrEmpty
        $all = @($Commands | ForEach-Object { $_.GetCommandName() })
        foreach ($bad in 'Set-Acl', 'Remove-ADObject', 'Set-ADAccountPassword', 'Set-ADUser', 'Set-ADGroup', 'Set-ADObject', 'Rename-ADObject', 'Disable-ADAccount', 'Invoke-Expression', 'Start-Process', 'Invoke-Command', 'Remove-Item') {
            $all | Should -Not -Contain $bad
        }
    }

    It '修改 AD 的指令只出現在 Invoke-ADChangeItem 一個函式中' {
        $ChangeCommands.Count | Should -BeGreaterThan 0
        foreach ($c in $ChangeCommands) {
            Get-ParentFunctionName $c | Should -Be 'Invoke-ADChangeItem' -Because "$($c.GetCommandName()) 出現在第 $($c.Extent.StartLineNumber) 行"
        }
    }

    It 'Invoke-ADChangeItem 只由 Invoke-ADChangePlan 呼叫' {
        $calls = @($Commands | Where-Object { $_.GetCommandName() -eq 'Invoke-ADChangeItem' })
        $calls.Count | Should -Be 1
        Get-ParentFunctionName $calls[0] | Should -Be 'Invoke-ADChangePlan'
    }

    It 'Invoke-ADChangePlan 只在使用者輸入大寫 YES 之後才呼叫' {
        $calls = @($Commands | Where-Object { $_.GetCommandName() -eq 'Invoke-ADChangePlan' })
        $calls.Count | Should -Be 1
        Get-ParentFunctionName $calls[0] | Should -Be 'Invoke-PlanReview'
        # 往上找 if 判斷式，條件必須是「-ceq 'YES'」（區分大小寫）
        $p = $calls[0].Parent; $guard = $null
        while ($p -and -not $guard) {
            if ($p -is [System.Management.Automation.Language.IfStatementAst]) { $guard = $p }
            $p = $p.Parent
        }
        $guard | Should -Not -BeNullOrEmpty
        $guard.Clauses[0].Item1.Extent.Text | Should -Match "-ceq 'YES'"
    }

    It '寫入資料夾權限只有一個地方：Save-FolderSecurity，而且只由執行流程呼叫' {
        $writes = @($Methods | Where-Object { $_.Member.Extent.Text -eq 'SetAccessControl' })
        $writes.Count | Should -Be 2 -Because 'Windows PowerShell 5.1 與 PowerShell 7 各一種寫法'
        foreach ($m in $writes) { Get-ParentFunctionName $m | Should -Be 'Save-FolderSecurity' }
        # 呼叫鏈：Invoke-ADChangePlan → Invoke-FolderPermissionChange → Save-FolderSecurity
        foreach ($pair in @(@('Save-FolderSecurity', 'Invoke-FolderPermissionChange'), @('Edit-FolderSecurity', 'Invoke-FolderPermissionChange'), @('Invoke-FolderPermissionChange', 'Invoke-ADChangePlan'))) {
            $calls = @($Commands | Where-Object { $_.GetCommandName() -eq $pair[0] })
            $calls.Count | Should -Be 1 -Because "$($pair[0]) 只能有一個呼叫的地方"
            Get-ParentFunctionName $calls[0] | Should -Be $pair[1]
        }
        foreach ($m in @($Methods | Where-Object { $_.Member.Extent.Text -in 'AddAccessRule', 'RemoveAccessRuleSpecific' })) { Get-ParentFunctionName $m | Should -Be 'Edit-FolderSecurity' }
    }

    It '不會變更擁有者、中斷繼承、整批覆蓋權限，也不會刪除檔案' {
        $names = @($Methods | ForEach-Object { $_.Member.Extent.Text } | Sort-Object -Unique)
        foreach ($bad in 'SetOwner', 'SetGroup', 'SetAccessRuleProtection', 'SetAuditRuleProtection', 'PurgeAccessRules', 'RemoveAccessRuleAll', 'RemoveAccessRule', 'ResetAccessRule', 'SetAccessRule',
            'ModifyAccessRule', 'AddAuditRule', 'SetAuditRule', 'SetSecurityDescriptorSddlForm', 'SetSecurityDescriptorBinaryForm', 'Persist', 'Delete', 'MoveTo') {
            $names | Should -Not -Contain $bad
        }
        $all = @($Commands | ForEach-Object { $_.GetCommandName() })
        foreach ($bad in 'icacls', 'icacls.exe', 'takeown', 'takeown.exe', 'cacls', 'subinacl') { $all | Should -Not -Contain $bad }
    }

    It '修改資料夾權限之前一定先備份' {
        $fn = $Ast.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Invoke-ADChangePlan' }, $true)
        $text = $fn.Extent.Text
        $text.IndexOf('Save-PermissionBackup -Items') | Should -BeGreaterThan 0
        $text.IndexOf('Save-PermissionBackup -Items') | Should -BeLessThan $text.IndexOf('Invoke-FolderPermissionChange -Items')
    }

    It '執行函式不會被匯出（只能透過預覽畫面確認後執行）' {
        $exports = @($Commands | Where-Object { $_.GetCommandName() -eq 'Export-ModuleMember' })
        $exports.Count | Should -Be 1
        $text = $exports[0].Extent.Text
        $text | Should -Not -Match 'Invoke-ADChangePlan'
        $text | Should -Not -Match 'Invoke-ADChangeItem'
        $text | Should -Not -Match 'FolderSecurity|FolderPermissionChange'
    }

    It '查詢模組（ADPermissionQuery.psm1）仍然沒有任何修改 AD 的指令' {
        $q = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot '..' 'ADPermissionQuery.psm1'), [ref]$null, [ref]$null)
        $names = @($q.FindAll({ param($n) $n -is [System.Management.Automation.Language.CommandAst] }, $true) | ForEach-Object { $_.GetCommandName() })
        @($names | Where-Object { $_ -match '^(New|Add|Remove|Set|Move|Rename|Enable|Disable|Unlock)-AD' }) | Should -BeNullOrEmpty
    }

    It '檔案為 UTF-8 with BOM' {
        $Bytes[0..2] | Should -Be @(0xEF, 0xBB, 0xBF)
    }
}
