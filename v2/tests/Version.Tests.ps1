#Requires -Modules @{ ModuleName = 'Pester'; ModuleVersion = '5.0.0' }
# 版本一致性檢查：程式內的版本號、模組檔頭、README 標題，都必須和所在的版本資料夾名稱相同。
# 之後複製成新版本（例如 v1 → v2）時，若漏改任何一處，這裡會失敗提醒。

BeforeAll {
    $script:Root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
    $script:Folder = Split-Path -Path $Root -Leaf
}

Describe '版本一致性' {
    It '版本資料夾名稱是 v 加數字（主版本 v1、v2…；次版本 v1.1、v1.2…）' {
        $Folder | Should -Match '^v\d+(\.\d+)?$'
    }
    It '程式內的版本號（$script:ToolVersion）與資料夾名稱相同，並顯示在標題' {
        Import-Module (Join-Path $Root 'ADPermissionQuery.psm1') -Force
        try {
            Get-ADToolVersion | Should -Be $Folder
            $global:BannerText = New-Object System.Collections.Generic.List[string]
            Mock -ModuleName ADPermissionQuery Write-Host { $global:BannerText.Add([string]$Object) }
            InModuleScope ADPermissionQuery { Show-Banner }
            ($global:BannerText -join "`n") | Should -Match ([regex]::Escape($Folder))
        }
        finally { Remove-Module ADPermissionQuery -ErrorAction SilentlyContinue }
    }
    It '模組與啟動腳本開頭註解中的版本與資料夾名稱相同' {
        foreach ($f in 'ADPermissionQuery.psm1', 'ADManagement.psm1', 'Start-ADPermissionQuery.ps1') {
            $head = (Get-Content -LiteralPath (Join-Path $Root $f) -TotalCount 5 -Encoding UTF8) -join "`n"
            $head | Should -Match ("版本：" + [regex]::Escape($Folder) + '(?![\d.])') -Because "$f 的檔頭要寫「版本：$Folder」"
        }
    }
    It '版本資料夾內 README 的標題寫的是這個版本' {
        $title = Get-Content -LiteralPath (Join-Path $Root 'README.md') -TotalCount 1 -Encoding UTF8
        $title | Should -Match ("— " + [regex]::Escape($Folder) + '$')
    }
    It '最上層 README 的版本紀錄有這個版本' {
        $top = Join-Path (Split-Path $Root -Parent) 'README.md'
        if (-not (Test-Path -LiteralPath $top)) { Set-ItResult -Skipped -Because '單獨複製版本資料夾時沒有最上層 README' ; return }
        (Get-Content -LiteralPath $top -Raw -Encoding UTF8) | Should -Match ("\|\s*" + [regex]::Escape($Folder) + "\s*\|")
    }
}
