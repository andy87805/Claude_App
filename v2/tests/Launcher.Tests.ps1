#Requires -Modules @{ ModuleName = 'Pester'; ModuleVersion = '5.0.0' }
# 啟動腳本測試：檔案用各種方式下載 / 存檔後（有無 BOM、BOM 重複、ANSI），都要能正常啟動。
# 在獨立的 PowerShell 程序中執行，該程序沒有 ActiveDirectory 模組，所以會顯示 RSAT 說明後結束，
# 不會連線到任何 AD。

BeforeDiscovery {
    $script:Variants = @(
        @{ Variant = '原始檔'                                    ; Kind = 'original' }
        @{ Variant = '模組檔無 BOM'                              ; Kind = 'nobom' }
        @{ Variant = '複製貼上後用記事本存檔（模組檔 BOM 重複）'  ; Kind = 'doublebom' }
        @{ Variant = '模組檔開頭 BOM 變成亂碼文字'               ; Kind = 'mojibake' }
        @{ Variant = 'Windows 換行 (CRLF)'                       ; Kind = 'crlf' }
        @{ Variant = '模組檔為 UTF-16LE 有 BOM（5.1 的 > / Out-File、記事本「Unicode」）' ; Kind = 'utf16le' }
        @{ Variant = '模組檔為 UTF-16LE 無 BOM'                  ; Kind = 'utf16le-nobom' }
        @{ Variant = '模組檔為 UTF-16BE 有 BOM'                  ; Kind = 'utf16be' }
        @{ Variant = '兩個檔案都是 UTF-16LE'                     ; Kind = 'utf16le-both' }
    )
}

BeforeAll {
    $script:Root = Join-Path $PSScriptRoot '..'
    $script:Pwsh = (Get-Process -Id $PID).Path
    $script:Bom = [byte[]](0xEF, 0xBB, 0xBF)

    function New-LauncherCopy {
        param([string]$Kind, [scriptblock]$ModuleBytes)
        $dir = Join-Path $TestDrive ([guid]::NewGuid())
        New-Item -ItemType Directory -Path $dir | Out-Null
        $startBytes = [System.IO.File]::ReadAllBytes((Join-Path $Root 'Start-ADPermissionQuery.ps1'))
        $modBytes = [System.IO.File]::ReadAllBytes((Join-Path $Root 'ADPermissionQuery.psm1'))
        $modNoBom = $modBytes[3..($modBytes.Length - 1)]
        switch ($Kind) {
            'original'  { }
            'nobom'     { $modBytes = $modNoBom }
            # 從 GitHub 網頁複製貼上、再用記事本存成「UTF-8 with BOM」：
            # 模組檔與啟動腳本原本都有 BOM → 各變成兩個（雙擊 AD工具.cmd 時仍要能啟動）
            'doublebom' { $modBytes = $Bom + $modBytes; $startBytes = $Bom + $startBytes }
            'mojibake'  {
                $prefix = [System.Text.Encoding]::UTF8.GetBytes([string]::new([char[]](0xEF, 0xBB, 0xBF)))
                $modBytes = $Bom + $prefix + $modNoBom
                $startBytes = $Bom + $startBytes
            }
            'crlf'      {
                $t = [System.Text.Encoding]::UTF8.GetString($modNoBom) -replace "`r?`n", "`r`n"
                $modBytes = $Bom + [System.Text.Encoding]::UTF8.GetBytes($t)
                $s = [System.Text.Encoding]::UTF8.GetString($startBytes, 3, $startBytes.Length - 3) -replace "`r?`n", "`r`n"
                $startBytes = $Bom + [System.Text.Encoding]::UTF8.GetBytes($s)
            }
            'utf16le'       { $modBytes = [byte[]](0xFF, 0xFE) + [System.Text.Encoding]::Unicode.GetBytes([System.Text.Encoding]::UTF8.GetString($modNoBom)) }
            'utf16le-nobom' { $modBytes = [System.Text.Encoding]::Unicode.GetBytes([System.Text.Encoding]::UTF8.GetString($modNoBom)) }
            'utf16be'       { $modBytes = [byte[]](0xFE, 0xFF) + [System.Text.Encoding]::BigEndianUnicode.GetBytes([System.Text.Encoding]::UTF8.GetString($modNoBom)) }
            'utf16le-both'  {
                $modBytes = [byte[]](0xFF, 0xFE) + [System.Text.Encoding]::Unicode.GetBytes([System.Text.Encoding]::UTF8.GetString($modNoBom))
                $startBytes = [byte[]](0xFF, 0xFE) + [System.Text.Encoding]::Unicode.GetBytes([System.Text.Encoding]::UTF8.GetString($startBytes, 3, $startBytes.Length - 3))
            }
            'damaged'   {
                # 用錯誤編碼讀取後又存回去（例如 Big5 讀 UTF-8 檔再存成 UTF-8），內容已無法還原
                [System.Text.Encoding]::RegisterProvider([System.Text.CodePagesEncodingProvider]::Instance)
                $t = [System.Text.Encoding]::GetEncoding(950).GetString($modNoBom)
                $modBytes = $Bom + [System.Text.Encoding]::UTF8.GetBytes($t)
            }
            'big5'      {
                [System.Text.Encoding]::RegisterProvider([System.Text.CodePagesEncodingProvider]::Instance)
                $t = [System.Text.Encoding]::UTF8.GetString($modNoBom)
                $modBytes = [System.Text.Encoding]::GetEncoding(950).GetBytes($t)
            }
        }
        [System.IO.File]::WriteAllBytes((Join-Path $dir 'Start-ADPermissionQuery.ps1'), [byte[]]$startBytes)
        [System.IO.File]::WriteAllBytes((Join-Path $dir 'ADPermissionQuery.psm1'), [byte[]]$modBytes)
        return $dir
    }

    # 從 AD工具.cmd 取出它實際執行的 PowerShell 指令（-Command "..." 的內容），測試時用一樣的方式啟動
    $cmdLine = (Get-Content -LiteralPath (Join-Path $Root 'AD工具.cmd') | Where-Object { $_ -like 'powershell.exe *' } | Select-Object -First 1)
    $script:CmdCommand = [regex]::Match($cmdLine, '-Command "(.*)"$').Groups[1].Value

    function Invoke-Launcher {
        <# 模擬雙擊 AD工具.cmd：設定 AD_TOOL_ROOT、SCRIPT 環境變數，執行 .cmd 中的同一段指令（%* 換成 -NoLog） #>
        param([string]$Dir, [string]$Culture = 'zh-TW')
        $env:AD_TOOL_ROOT = (Join-Path $Dir '') 
        $env:SCRIPT = Join-Path $Dir 'Start-ADPermissionQuery.ps1'
        $cmd = $CmdCommand.Replace('%*', '-NoLog')
        if ($Culture) { $cmd = "[System.Globalization.CultureInfo]::CurrentCulture = '$Culture'; $cmd" }
        try { $out = & $Pwsh -NoLogo -NoProfile -NonInteractive -Command $cmd 2>&1 }
        finally { Remove-Item Env:AD_TOOL_ROOT, Env:SCRIPT -ErrorAction SilentlyContinue }
        [pscustomobject]@{ ExitCode = $LASTEXITCODE; Text = ($out | Out-String) }
    }
}

Describe '啟動腳本：<Variant>' -ForEach $Variants {
    It '可以正常載入模組並顯示中文' {
        $dir = New-LauncherCopy -Kind $Kind
        $r = Invoke-Launcher -Dir $dir
        $r.Text | Should -Not -Match 'ParserError|UnexpectedAttribute|未預期|Unexpected'
        $r.Text | Should -Match 'AD 權限查詢工具（唯讀，不會修改 AD）'
        $r.Text | Should -Match '找不到 ActiveDirectory 模組'
        $r.Text | Should -Not -Match '無法辨識的字元'
        $r.ExitCode | Should -Be 2      # 2 = 沒有安裝 RSAT（測試環境沒有 ActiveDirectory 模組）
    }
}

Describe '啟動腳本：模組檔被存成 Big5（記事本選 ANSI）' {
    It '在繁體中文 Windows 上改用 ANSI 編碼讀取' {
        $dir = New-LauncherCopy -Kind 'big5'
        $r = Invoke-Launcher -Dir $dir -Culture 'zh-TW'
        $r.Text | Should -Match 'AD 權限查詢工具（唯讀，不會修改 AD）'
        $r.Text | Should -Match '找不到 ActiveDirectory 模組'
    }
}

Describe '啟動腳本：模組檔已損壞' {
    It '只顯示一則清楚的說明，不會噴出大量剖析錯誤' {
        $dir = New-LauncherCopy -Kind 'damaged'
        $r = Invoke-Launcher -Dir $dir
        $r.Text | Should -Match '無法正確讀取'
        $r.Text | Should -Match '請重新下載'
        $r.Text | Should -Not -Match 'Set-ADPermissionQueryOption'
        $r.Text | Should -Not -Match 'Not all parse errors were reported'
    }
}

Describe '啟動腳本：同時有管理模組' {
    It '載入兩個模組，顯示查詢與管理的上層選單標題' {
        $dir = New-LauncherCopy -Kind 'original'
        Copy-Item -LiteralPath (Join-Path $Root 'ADManagement.psm1') -Destination $dir
        $r = Invoke-Launcher -Dir $dir
        $r.Text | Should -Not -Match 'ParserError|無法正確讀取'
        $r.Text | Should -Match 'AD 權限查詢與管理工具'
        $r.Text | Should -Match '找不到 ActiveDirectory 模組'
    }
    It '管理模組存成 UTF-16 也能載入' {
        $dir = New-LauncherCopy -Kind 'original'
        $b = [System.IO.File]::ReadAllBytes((Join-Path $Root 'ADManagement.psm1'))
        $t = [System.Text.Encoding]::UTF8.GetString($b, 3, $b.Length - 3)
        [System.IO.File]::WriteAllBytes((Join-Path $dir 'ADManagement.psm1'), [byte[]](@(0xFF, 0xFE) + [System.Text.Encoding]::Unicode.GetBytes($t)))
        $r = Invoke-Launcher -Dir $dir
        $r.Text | Should -Match 'AD 權限查詢與管理工具'
    }
    It '-QueryOnly 時只載入查詢功能' {
        $dir = New-LauncherCopy -Kind 'original'
        Copy-Item -LiteralPath (Join-Path $Root 'ADManagement.psm1') -Destination $dir
        $script = Join-Path $dir 'Start-ADPermissionQuery.ps1'
        $out = & $Pwsh -NoLogo -NoProfile -NonInteractive -Command "& '$script' -NoLog -QueryOnly" 2>&1 | Out-String
        $out | Should -Match 'AD 權限查詢工具（唯讀，不會修改 AD）'
        $out | Should -Not -Match '查詢與管理工具'
        $out | Should -Not -Match '目前只有查詢功能'
    }
}

Describe '雙擊啟動檔 AD工具.cmd' {
    BeforeAll {
        $script:CmdFile = Join-Path $Root 'AD工具.cmd'
        $script:CmdBytes = [System.IO.File]::ReadAllBytes($CmdFile)
        $script:CmdText = [System.Text.Encoding]::ASCII.GetString($CmdBytes)
    }
    It '純 ASCII 且使用 CRLF 換行（cmd.exe 才能正確執行）' {
        @($CmdBytes | Where-Object { $_ -ge 0x80 }).Count | Should -Be 0
        $lf = @($CmdBytes | Where-Object { $_ -eq 0x0A }).Count
        $crlf = ([regex]::Matches($CmdText, "`r`n")).Count
        $crlf | Should -Be $lf
    }
    It '用 -ExecutionPolicy Bypass 執行同資料夾的啟動腳本，並傳遞參數' {
        $CmdText | Should -Match 'set "SCRIPT=%~dp0Start-ADPermissionQuery\.ps1"'
        $CmdText | Should -Match 'set "AD_TOOL_ROOT=%~dp0"'
        $CmdText | Should -Match 'powershell\.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -Command "'
        $CmdText | Should -Match 'TrimStart\(\[char\]0xFEFF\)'
        $CmdText | Should -Match '%\*; exit \$LASTEXITCODE"'
        $CmdCommand | Should -Not -BeNullOrEmpty
        $CmdText | Should -Match 'if errorlevel 1 \('
        $CmdText | Should -Match 'pause'
    }
    It '直接用 PowerShell 執行（-File）時，結束代碼一樣會傳回' {
        $dir = New-LauncherCopy -Kind 'original'
        & $Pwsh -NoLogo -NoProfile -ExecutionPolicy Bypass -File (Join-Path $dir 'Start-ADPermissionQuery.ps1') -NoLog | Out-Null
        $LASTEXITCODE | Should -Be 2
        Remove-Item -LiteralPath (Join-Path $dir 'ADPermissionQuery.psm1')
        & $Pwsh -NoLogo -NoProfile -ExecutionPolicy Bypass -File (Join-Path $dir 'Start-ADPermissionQuery.ps1') -NoLog 2>&1 | Out-Null
        $LASTEXITCODE | Should -Be 1
    }
}

Describe '啟動腳本：沒有管理模組時說明原因' {
    It '資料夾中沒有 ADManagement.psm1：提示要放到哪裡' {
        $dir = New-LauncherCopy -Kind 'original'
        $r = Invoke-Launcher -Dir $dir
        $r.Text | Should -Match '目前只有查詢功能：這個資料夾中沒有管理模組 ADManagement\.psm1'
        $r.Text | Should -Match ([regex]::Escape($dir))
    }
    It '檔名被存成 ADManagement.psm1.txt：指出檔名不正確' {
        $dir = New-LauncherCopy -Kind 'original'
        Copy-Item -LiteralPath (Join-Path $Root 'ADManagement.psm1') -Destination (Join-Path $dir 'ADManagement.psm1.txt')
        $r = Invoke-Launcher -Dir $dir
        $r.Text | Should -Match '找到「ADManagement\.psm1\.txt」，但檔名不正確'
        $r.Text | Should -Not -Match '查詢與管理工具'
    }
    It '有管理模組時不提示' {
        $dir = New-LauncherCopy -Kind 'original'
        Copy-Item -LiteralPath (Join-Path $Root 'ADManagement.psm1') -Destination $dir
        $r = Invoke-Launcher -Dir $dir
        $r.Text | Should -Not -Match '目前只有查詢功能'
    }
}

Describe '啟動腳本：訊息使用正確的檔名' {
    It '管理模組有亂碼時，警告訊息寫的是 ADManagement.psm1' {
        $dir = New-LauncherCopy -Kind 'original'
        $b = [System.IO.File]::ReadAllBytes((Join-Path $Root 'ADManagement.psm1'))
        $t = [System.Text.Encoding]::UTF8.GetString($b, 3, $b.Length - 3) + "`n# broken: $([char]0xFFFD)`n"
        [System.IO.File]::WriteAllText((Join-Path $dir 'ADManagement.psm1'), $t, (New-Object System.Text.UTF8Encoding($true)))
        $r = Invoke-Launcher -Dir $dir
        $r.Text | Should -Match 'ADManagement\.psm1 有無法辨識的字元'
        $r.Text | Should -Not -Match 'ADPermissionQuery\.psm1 有無法辨識的字元'
    }
}

Describe '雙擊 AD工具.cmd 的啟動方式' {
    It '結束代碼會傳回（沒有 RSAT = 2、缺少模組檔 = 1），讓 .cmd 視窗停住' {
        $dir = New-LauncherCopy -Kind 'original'
        (Invoke-Launcher -Dir $dir).ExitCode | Should -Be 2
        Remove-Item -LiteralPath (Join-Path $dir 'ADPermissionQuery.psm1')
        (Invoke-Launcher -Dir $dir).ExitCode | Should -Be 1
    }
    It '啟動腳本被存成 ANSI（Big5）時，中文註解變亂碼也不影響啟動' {
        $dir = New-LauncherCopy -Kind 'original'
        [System.Text.Encoding]::RegisterProvider([System.Text.CodePagesEncodingProvider]::Instance)
        $sb = [System.IO.File]::ReadAllBytes((Join-Path $dir 'Start-ADPermissionQuery.ps1'))
        $t = [System.Text.Encoding]::UTF8.GetString($sb, 3, $sb.Length - 3)
        [System.IO.File]::WriteAllBytes((Join-Path $dir 'Start-ADPermissionQuery.ps1'), [System.Text.Encoding]::GetEncoding(950).GetBytes($t))
        $r = Invoke-Launcher -Dir $dir
        $r.Text | Should -Match '找不到 ActiveDirectory 模組'
        $r.ExitCode | Should -Be 2
    }
}

Describe '啟動腳本：缺少模組檔' {
    It '顯示清楚的錯誤訊息' {
        $dir = New-LauncherCopy -Kind 'original'
        Remove-Item -LiteralPath (Join-Path $dir 'ADPermissionQuery.psm1')
        $r = Invoke-Launcher -Dir $dir
        $r.Text | Should -Match '找不到 ADPermissionQuery\.psm1'
    }
}
