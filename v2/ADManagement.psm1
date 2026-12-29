#Requires -Version 5.1
<#
    ADManagement.psm1 — AD 管理模組（會修改 AD 與資料夾權限）　版本：v2
    功能：新增群組 / 使用者、加入 / 移除群組成員、搬移物件到其他 OU、
          修改資料夾權限（NTFS）、從 Excel / CSV 批次匯入、用還原清單復原。

    ★ 這個模組「會修改 AD 與資料夾權限」，因此：
      1. 所有動作都先建立「變更預覽」（dry run）：每一筆會做什麼、略過什麼、哪裡有錯，預覽時只查詢 AD、不會修改。
      2. 確認後要輸入大寫 YES 才會執行；執行後產生結果報表與還原清單。
      3. 會修改 AD 的指令只出現在 Invoke-ADChangeItem 這一個函式中
         會寫入資料夾權限的只有 Save-FolderSecurity 這一個函式
         （tests\ManagementSafety.Tests.ps1 會靜態掃描確認，並檢查只有輸入 YES 後才會執行）。
      4. 修改資料夾權限之前，會先把原本的完整權限備份成檔案；備份失敗就不會修改。
    ★ 需要先載入 ADPermissionQuery.psm1（共用的顯示 / 查詢函式）。

    ■ 處理流程
      讀取資料（Excel / CSV / 單筆輸入）→ 轉成標準欄位 → 建立變更預覽（只查詢）→
      使用者檢視、確認（必要時詢問「需確認」的項目）→ 輸入 YES → 依序執行 → 結果報表 + 還原清單

    ■ 目錄（依檔案中的順序）
      1. 欄位名稱對照      ：Excel 標題（中文 / 英文）對應到程式內部欄位；工作表名稱對應到資料種類
      2. 讀取 Excel 與 CSV ：不需要安裝 Excel，直接解析 .xlsx（zip + XML）；CSV 自動判斷編碼
      3. 產生 Excel 範本   ：空白範本與「說明」工作表；寫出 .xlsx 檔
      4. 變更預覽（dry run）：檢查每一筆資料、查詢 AD 現況，標示將執行 / 需確認 / 略過 / 錯誤（只查詢、不修改）
      5. 資料夾權限        ：讀取資料夾權限、擋下系統資料夾、比對並建立權限變更的預覽（只讀取）
      6. 還原清單          ：產生與讀取還原清單、權限備份，建立復原用的預覽
      7. 執行（★唯一會修改的地方）：Invoke-ADChangeItem（AD）、Save-FolderSecurity（資料夾權限）、Invoke-ADChangePlan
      8. 預覽與確認畫面    ：顯示預覽、詢問確認、輸入 YES 後執行並顯示結果
      9. 管理選單          ：單筆輸入表單、批次匯入、範本、還原，以及最上層的「查詢 / 管理」選單
#>

# 這次執行中記住的資料：最後一份還原清單、單筆輸入時上一次輸入的 OU（LastOU_群組 等）
$script:Mgmt = @{
    LastUndoPath = $null
}
# 一次匯入的資料上限（避免不小心匯入過大的檔案）
$script:MaxBatchRows = 5000

# ---------------------------------------------------------------------------
# 1. 欄位名稱對照（Excel 標題可用中文或英文，標題後面的 * 與空白會被忽略）
# ---------------------------------------------------------------------------
$script:FieldAliases = @{
    Group      = [ordered]@{
        Name           = @('群組名稱', '名稱', 'GroupName', 'Name')
        SamAccountName = @('帳號', '群組帳號', 'sAMAccountName', 'SamAccountName')
        Path           = @('OU', '路徑', '位置', 'Path')
        Scope          = @('範圍', '群組範圍', 'GroupScope', 'Scope')
        Category       = @('類型', '群組類型', 'GroupCategory', 'Category')
        DisplayName    = @('顯示名稱', 'DisplayName')
        Description    = @('描述', 'Description')
        Info           = @('附註', '備註', 'Notes', 'Info')
        Members        = @('成員', 'Members')
        MemberOf       = @('加入到群組', '所屬群組', 'MemberOf')
    }
    User       = [ordered]@{
        SamAccountName        = @('帳號', '使用者帳號', 'sAMAccountName', 'SamAccountName')
        Surname               = @('姓', 'Surname', 'LastName')
        GivenName             = @('名', 'GivenName', 'FirstName')
        DisplayName           = @('顯示名稱', '姓名', 'DisplayName')
        Path                  = @('OU', '路徑', '位置', 'Path')
        UserPrincipalName     = @('UPN', '登入名稱', 'UserPrincipalName')
        EmailAddress          = @('Email', 'E-mail', '電子郵件', 'Mail', 'EmailAddress')
        Department            = @('部門', 'Department')
        Title                 = @('職稱', 'Title')
        Company               = @('公司', 'Company')
        Office                = @('辦公室', 'Office')
        OfficePhone           = @('電話', 'OfficePhone', 'Phone', 'TelephoneNumber')
        MobilePhone           = @('手機', 'MobilePhone', 'Mobile')
        EmployeeID            = @('員工編號', 'EmployeeID')
        Manager               = @('主管', '主管帳號', 'Manager')
        Description           = @('描述', 'Description')
        Info                  = @('附註', '備註', 'Notes', 'Info')
        AccountExpirationDate = @('帳號到期日', '到期日', 'AccountExpirationDate')
        Enabled               = @('啟用', 'Enabled')
        MemberOf              = @('加入群組', '群組', 'MemberOf')
    }
    Membership = [ordered]@{
        Group  = @('群組', '群組名稱', 'Group')
        Member = @('成員', '帳號', '成員帳號', 'Member')
    }
    Move       = [ordered]@{
        Object   = @('物件', '帳號', '名稱', '物件名稱', 'Object', 'Identity', 'SamAccountName', 'Name')
        SourceOU = @('目前 OU', '來源 OU', '原 OU', '目前位置', 'SourceOU', 'From')
        TargetOU = @('目標 OU', '新 OU', '搬到', 'TargetOU', 'To', 'TargetPath')
    }
    Permission = [ordered]@{
        Folder  = @('資料夾', '資料夾路徑', '路徑', 'Folder', 'Path')
        Account = @('帳戶', '帳號', '群組', '使用者', '群組或使用者', 'Account', 'Identity')
        Action  = @('動作', 'Action')
        Rights  = @('權限', 'Rights', 'Permission')
    }
}

# 工作表名稱 → 資料種類
$script:SheetKinds = [ordered]@{
    Group         = @('群組', 'Groups', 'Group', '新增群組')
    User          = @('使用者', 'Users', 'User', '新增使用者')
    AddMember     = @('群組成員', '加入成員', 'Members', 'AddMembers')
    RemoveMember  = @('移除成員', 'RemoveMembers')
    Move          = @('搬移', '搬移物件', 'Move', 'MoveObjects')
    Permission    = @('資料夾權限', '權限', 'FolderPermissions', 'Permissions')
}

# ---------------------------------------------------------------------------
# 2. 讀取 Excel（.xlsx）與 CSV —— 不需要安裝 Excel 或其他模組
# ---------------------------------------------------------------------------
function Get-XmlChildText {
    <#
        取出 XML 節點底下第一個指定名稱子節點的文字（讀 Excel 內部 XML 用）。
    #>
    param($Node, [string]$LocalName)
    foreach ($c in $Node.ChildNodes) { if ($c.LocalName -eq $LocalName) { return $c.InnerText } }
    return $null
}

function Get-SharedStringText {
    <# 共用字串（含多段格式的文字），不含注音 / 拼音 #>
    param($Si)
    $sb = New-Object System.Text.StringBuilder
    foreach ($c in $Si.ChildNodes) {
        if ($c.LocalName -eq 't') { [void]$sb.Append($c.InnerText) }
        elseif ($c.LocalName -eq 'r') { $t = Get-XmlChildText $c 't'; if ($t) { [void]$sb.Append($t) } }
    }
    return $sb.ToString()
}

function ConvertFrom-ColumnLetter {
    <#
        把 Excel 儲存格位置的欄位字母轉成從 0 開始的欄號，例如 A1 → 0、C5 → 2、AA3 → 26。
    #>
    param([string]$Ref)
    $letters = ($Ref -replace '[0-9]', '').ToUpperInvariant()
    $n = 0
    foreach ($ch in $letters.ToCharArray()) { $n = $n * 26 + ([int]$ch - 64) }
    return $n - 1
}

function Read-ZipEntryXml {
    <#
        讀取 .xlsx（其實是 zip 壓縮檔）裡的某個 XML 檔；檔案不存在時回傳 $null。
        參數 Zip：已開啟的 ZipArchive；Name：檔案在壓縮檔中的路徑，例如 xl/workbook.xml
    #>
    param($Zip, [string]$Name)
    $e = $Zip.GetEntry($Name)
    if (-not $e) { return $null }
    $sr = New-Object System.IO.StreamReader($e.Open(), [System.Text.Encoding]::UTF8)
    try { $xml = New-Object System.Xml.XmlDocument; $xml.LoadXml($sr.ReadToEnd()); return $xml }
    finally { $sr.Dispose() }
}

function Get-DateStyleSet {
    <# 找出哪些儲存格樣式是日期格式，讀到數字時才知道要轉成日期 #>
    param($StylesXml)
    $set = New-Object 'System.Collections.Generic.HashSet[int]'
    if (-not $StylesXml) { return , $set }
    $custom = @{}
    foreach ($n in $StylesXml.GetElementsByTagName('numFmt')) {
        $custom[[int]$n.GetAttribute('numFmtId')] = $n.GetAttribute('formatCode')
    }
    $cellXfs = $StylesXml.GetElementsByTagName('cellXfs')
    if ($cellXfs.Count -eq 0) { return , $set }
    $i = 0
    foreach ($xf in $cellXfs[0].ChildNodes) {
        if ($xf.LocalName -ne 'xf') { continue }
        $id = 0; [void][int]::TryParse($xf.GetAttribute('numFmtId'), [ref]$id)
        $isDate = ($id -ge 14 -and $id -le 22) -or ($id -ge 45 -and $id -le 47) -or ($id -ge 27 -and $id -le 36) -or ($id -ge 50 -and $id -le 58)
        if (-not $isDate -and $custom.ContainsKey($id)) {
            $code = ($custom[$id] -replace '"[^"]*"', '' -replace '\[[^\]]*\]', '')
            $isDate = $code -match '[yYdD]' -or ($code -match 'm' -and $code -notmatch '0')
        }
        if ($isDate) { [void]$set.Add($i) }
        $i++
    }
    return , $set
}

function Read-XlsxWorkbook {
    <# 讀取 .xlsx：回傳 [ordered] 工作表名稱 → 資料列（每列含 __Row 列號） #>
    param([Parameter(Mandatory)][string]$Path)
    Add-Type -AssemblyName System.IO.Compression -ErrorAction SilentlyContinue
    Add-Type -AssemblyName System.IO.Compression.FileSystem -ErrorAction SilentlyContinue
    # 用共用讀取模式開檔，Excel 正開著這個檔案時也能讀
    $fs = [System.IO.File]::Open($Path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
    try {
        $zip = New-Object System.IO.Compression.ZipArchive($fs, [System.IO.Compression.ZipArchiveMode]::Read)
    }
    catch {
        $fs.Dispose()
        throw "無法讀取 Excel 檔（可能不是 .xlsx 格式，或檔案已損壞）：$($_.Exception.Message)"
    }
    try {
        $shared = @()
        $ss = Read-ZipEntryXml $zip 'xl/sharedStrings.xml'
        if ($ss) { $shared = @(foreach ($si in $ss.DocumentElement.ChildNodes) { if ($si.LocalName -eq 'si') { Get-SharedStringText $si } }) }
        $dateStyles = Get-DateStyleSet (Read-ZipEntryXml $zip 'xl/styles.xml')

        $wb = Read-ZipEntryXml $zip 'xl/workbook.xml'
        $rels = Read-ZipEntryXml $zip 'xl/_rels/workbook.xml.rels'
        if (-not $wb -or -not $rels) { throw '找不到工作表資料，檔案可能不是 Excel 活頁簿。' }
        $relMap = @{}
        foreach ($r in $rels.DocumentElement.ChildNodes) { if ($r.LocalName -eq 'Relationship') { $relMap[$r.GetAttribute('Id')] = $r.GetAttribute('Target') } }

        $result = [ordered]@{}
        $relNs = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
        foreach ($sheet in $wb.GetElementsByTagName('sheet')) {
            $name = $sheet.GetAttribute('name')
            $target = $relMap[$sheet.GetAttribute('id', $relNs)]
            if (-not $target) { continue }
            $entry = if ($target.StartsWith('/')) { $target.TrimStart('/') } else { 'xl/' + $target }
            $sx = Read-ZipEntryXml $zip $entry
            if (-not $sx) { continue }

            $rows = New-Object System.Collections.Generic.List[object]
            $lastRow = 0
            foreach ($row in $sx.GetElementsByTagName('row')) {
                # r 屬性可以省略（少數軟體產生的檔案），這時就是上一列的下一列
                $rowNum = 0
                if (-not [int]::TryParse($row.GetAttribute('r'), [ref]$rowNum) -or $rowNum -le 0) { $rowNum = $lastRow + 1 }
                $lastRow = $rowNum
                $cells = @{}
                $auto = 0
                foreach ($c in $row.ChildNodes) {
                    if ($c.LocalName -ne 'c') { continue }
                    $ref = $c.GetAttribute('r')
                    $col = if ($ref) { ConvertFrom-ColumnLetter $ref } else { $auto }
                    $auto = $col + 1
                    $t = $c.GetAttribute('t')
                    $v = Get-XmlChildText $c 'v'
                    $text = switch ($t) {
                        's'         { if ($null -ne $v) { $shared[[int]$v] } else { '' } }
                        'inlineStr' { $is = $null; foreach ($x in $c.ChildNodes) { if ($x.LocalName -eq 'is') { $is = $x } }; if ($is) { Get-SharedStringText $is } else { '' } }
                        'b'         { if ($v -eq '1') { 'TRUE' } else { 'FALSE' } }
                        default     {
                            if ($null -eq $v) { '' }
                            else {
                                $style = 0; [void][int]::TryParse($c.GetAttribute('s'), [ref]$style)
                                $num = 0.0
                                if ($t -ne 'str' -and $dateStyles.Contains($style) -and [double]::TryParse($v, [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$num)) {
                                    $d = [DateTime]::FromOADate($num)
                                    if ($d.TimeOfDay.TotalSeconds -lt 1) { $d.ToString('yyyy-MM-dd') } else { $d.ToString('yyyy-MM-dd HH:mm') }
                                }
                                elseif ($t -ne 'str' -and [double]::TryParse($v, [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$num) -and $num -eq [Math]::Floor($num) -and [Math]::Abs($num) -lt 1e15) {
                                    ([decimal]$num).ToString([System.Globalization.CultureInfo]::InvariantCulture)
                                }
                                else { $v }
                            }
                        }
                    }
                    $cells[$col] = [string]$text
                }
                $rows.Add([pscustomobject]@{ Row = $rowNum; Cells = $cells })
            }
            $result[$name] = ConvertFrom-CellRows -Rows $rows.ToArray()
        }
        return $result
    }
    finally {
        $zip.Dispose()
        $fs.Dispose()
    }
}

function ConvertFrom-CellRows {
    <# 第一個非空白列當標題，其餘列轉成物件；整列空白的略過 #>
    param([object[]]$Rows)
    $header = $null
    $out = New-Object System.Collections.Generic.List[object]
    foreach ($r in $Rows) {
        $nonEmpty = @($r.Cells.Values | Where-Object { "$_".Trim() -ne '' })
        if ($nonEmpty.Count -eq 0) { continue }
        if (-not $header) { $header = $r.Cells; continue }
        $o = [ordered]@{ __Row = $r.Row }
        foreach ($k in ($header.Keys | Sort-Object)) {
            $h = "$($header[$k])".Trim()
            if (-not $h -or $o.Contains($h)) { continue }
            $o[$h] = if ($r.Cells.ContainsKey($k)) { "$($r.Cells[$k])".Trim() } else { '' }
        }
        $out.Add([pscustomobject]$o)
    }
    return , $out.ToArray()
}

function Read-CsvFile {
    <# 讀取 CSV：自動判斷 UTF-8（含 / 不含 BOM）、UTF-16、ANSI（Big5） #>
    param([Parameter(Mandatory)][string]$Path)
    $bytes = [System.IO.File]::ReadAllBytes($Path)
    $text = $null
    if ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF) { $text = [System.Text.Encoding]::UTF8.GetString($bytes, 3, $bytes.Length - 3) }
    elseif ($bytes.Length -ge 2 -and $bytes[0] -eq 0xFF -and $bytes[1] -eq 0xFE) { $text = [System.Text.Encoding]::Unicode.GetString($bytes, 2, $bytes.Length - 2) }
    elseif ($bytes.Length -ge 2 -and $bytes[0] -eq 0xFE -and $bytes[1] -eq 0xFF) { $text = [System.Text.Encoding]::BigEndianUnicode.GetString($bytes, 2, $bytes.Length - 2) }
    else {
        try { $text = (New-Object System.Text.UTF8Encoding($false, $true)).GetString($bytes) }
        catch {
            $cp = [System.Globalization.CultureInfo]::CurrentCulture.TextInfo.ANSICodePage
            $text = [System.Text.Encoding]::GetEncoding($cp).GetString($bytes)
        }
    }
    # 用 TextFieldParser 解析：引號內的逗號與換行（Excel 儲存格中按 Alt+Enter）都能正確處理
    Add-Type -AssemblyName Microsoft.VisualBasic
    $parser = New-Object Microsoft.VisualBasic.FileIO.TextFieldParser([System.IO.StringReader]$text)
    $parser.SetDelimiters(',')
    $parser.HasFieldsEnclosedInQuotes = $true
    $parser.TrimWhiteSpace = $false
    $cells = New-Object System.Collections.Generic.List[object]
    try {
        while (-not $parser.EndOfData) {
            $lineNo = $parser.LineNumber
            $fields = $parser.ReadFields()
            $h = @{}
            for ($i = 0; $i -lt $fields.Count; $i++) { $h[$i] = [string]$fields[$i] }
            $cells.Add([pscustomobject]@{ Row = $lineNo; Cells = $h })
        }
    }
    catch { throw "CSV 第 $($parser.ErrorLineNumber) 列格式有誤（可能是引號沒有成對）：$($_.Exception.Message)" }
    finally { $parser.Dispose() }
    # 和 Excel 相同的規則：第一個非空白列是標題、整列空白略過、重複的標題只取第一個
    return , (ConvertFrom-CellRows -Rows $cells.ToArray())
}

function Import-Spreadsheet {
    <#
    .SYNOPSIS
        讀取 Excel（.xlsx / .xlsm）或 CSV，回傳 [ordered] 工作表名稱 → 資料列。CSV 的工作表名稱為 'CSV'。
    #>
    [CmdletBinding()]
    param([Parameter(Mandatory)][string]$Path)
    if (-not (Test-Path -LiteralPath $Path)) { throw "找不到檔案：$Path" }
    $ext = [System.IO.Path]::GetExtension($Path).ToLowerInvariant()
    switch ($ext) {
        '.xlsx' { return (Read-XlsxWorkbook -Path $Path) }
        '.xlsm' { return (Read-XlsxWorkbook -Path $Path) }
        '.csv'  { $r = [ordered]@{}; $r['CSV'] = Read-CsvFile -Path $Path; return $r }
        '.xls'  { throw '不支援舊版 .xls 格式，請在 Excel 中「另存新檔」為 .xlsx 後再匯入。' }
        default { throw "不支援的檔案格式「$ext」，請使用 .xlsx 或 .csv。" }
    }
}

function ConvertTo-FieldRows {
    <#
        依欄位對照表把資料列轉成標準欄位名稱。
        回傳 @{ Rows = 轉換後的列; Unknown = 無法辨識的欄位名稱 }
    #>
    param([object[]]$Rows, [ValidateSet('Group', 'User', 'Membership', 'Move', 'Permission')][string]$Kind, [string]$SheetName = '')
    $aliases = $script:FieldAliases[$Kind]
    $lookup = @{}
    foreach ($field in $aliases.Keys) { foreach ($a in $aliases[$field]) { $lookup[($a -replace '\s', '').ToLowerInvariant()] = $field } }
    $unknown = New-Object System.Collections.Generic.List[string]
    $map = @{}
    if ($Rows.Count -gt 0) {
        foreach ($p in $Rows[0].PSObject.Properties) {
            if ($p.Name -eq '__Row') { continue }
            $key = ($p.Name -replace '[\*＊\s]', '').ToLowerInvariant()
            if ($lookup.ContainsKey($key)) { $map[$p.Name] = $lookup[$key] } else { $unknown.Add($p.Name) }
        }
    }
    $out = foreach ($r in $Rows) {
        $o = [ordered]@{ Source = $(if ($SheetName) { "$SheetName!$($r.__Row)" } else { "第 $($r.__Row) 列" }) }
        foreach ($field in $aliases.Keys) { $o[$field] = '' }
        foreach ($p in $r.PSObject.Properties) { if ($map.ContainsKey($p.Name)) { $o[$map[$p.Name]] = "$($p.Value)".Trim() } }
        [pscustomobject]$o
    }
    @{ Rows = @($out); Unknown = $unknown.ToArray() }
}

function Get-SheetKind {
    <#
        依工作表名稱判斷資料種類：群組 → Group、使用者 → User、群組成員 → AddMember、
        移除成員 → RemoveMember、搬移 → Move、資料夾權限 → Permission；不是匯入用的工作表回傳 $null。
    #>
    param([string]$SheetName)
    foreach ($k in $script:SheetKinds.Keys) {
        foreach ($n in $script:SheetKinds[$k]) { if ($SheetName.Trim() -ieq $n) { return $k } }
    }
    return $null
}

# ---------------------------------------------------------------------------
# 3. 產生 Excel 範本
# ---------------------------------------------------------------------------
function ConvertTo-XmlText {
    <#
        把文字中的 < > & " ' 轉成 XML 可用的寫法（寫 Excel 檔用）。
    #>
    param([string]$Text)
    return [System.Security.SecurityElement]::Escape($Text)
}

function New-SheetXml {
    <#
        產生一個工作表的 XML 內容：第 1 列是標題（套用粗體藍底樣式並凍結），之後是資料列。
        參數 Header：標題文字陣列；Rows：資料列（每列是一個陣列）；Widths：每欄寬度
    #>
    param([string[]]$Header, [object[]]$Rows, [int[]]$Widths)
    $sb = New-Object System.Text.StringBuilder
    [void]$sb.Append('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>')
    [void]$sb.Append('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">')
    [void]$sb.Append('<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>')
    [void]$sb.Append('<cols>')
    for ($i = 0; $i -lt $Header.Count; $i++) {
        $w = if ($Widths -and $i -lt $Widths.Count) { $Widths[$i] } else { 16 }
        [void]$sb.Append("<col min=`"$($i + 1)`" max=`"$($i + 1)`" width=`"$w`" customWidth=`"1`"/>")
    }
    [void]$sb.Append('</cols><sheetData>')
    $all = @(, $Header) + @($Rows)
    for ($r = 0; $r -lt $all.Count; $r++) {
        [void]$sb.Append("<row r=`"$($r + 1)`">")
        $vals = @($all[$r])
        for ($c = 0; $c -lt $vals.Count; $c++) {
            $col = ''
            $n = $c + 1
            while ($n -gt 0) { $m = ($n - 1) % 26; $col = [char](65 + $m) + $col; $n = [int][Math]::Floor(($n - 1) / 26) }
            $style = if ($r -eq 0) { ' s="1"' } else { '' }
            [void]$sb.Append("<c r=`"$col$($r + 1)`" t=`"inlineStr`"$style><is><t xml:space=`"preserve`">$(ConvertTo-XmlText ([string]$vals[$c]))</t></is></c>")
        }
        [void]$sb.Append('</row>')
    }
    [void]$sb.Append('</sheetData></worksheet>')
    return $sb.ToString()
}

function New-ImportTemplate {
    <#
    .SYNOPSIS
        產生批次匯入用的空白 Excel 範本（.xlsx）：「群組」「使用者」「群組成員」「移除成員」「搬移」「資料夾權限」只有標題列，
        「說明」工作表說明各欄位的填法。不會讀取或寫入任何網域資訊。
    #>
    [CmdletBinding()]
    param([Parameter(Mandatory)][string]$Path)
    $sheets = @(
        @{ Name = '群組'; Header = @('群組名稱*', '帳號', 'OU*', '範圍', '類型', '顯示名稱', '描述', '附註', '成員', '加入到群組')
            Widths = @(22, 18, 34, 10, 10, 18, 26, 26, 26, 22); Rows = @() }
        @{ Name = '使用者'; Header = @('帳號*', '姓', '名', '顯示名稱', 'OU*', 'UPN', 'Email', '部門', '職稱', '公司', '辦公室', '電話', '手機', '員工編號', '主管', '描述', '附註', '帳號到期日', '啟用', '加入群組')
            Widths = @(14, 8, 10, 14, 34, 24, 24, 12, 12, 12, 10, 12, 14, 12, 12, 20, 20, 14, 8, 24); Rows = @() }
        @{ Name = '群組成員'; Header = @('群組*', '成員*'); Widths = @(26, 26); Rows = @() }
        @{ Name = '移除成員'; Header = @('群組*', '成員*'); Widths = @(26, 26); Rows = @() }
        @{ Name = '搬移'; Header = @('物件*', '目前 OU', '目標 OU*'); Widths = @(24, 30, 34); Rows = @() }
        @{ Name = '資料夾權限'; Header = @('資料夾*', '帳戶*', '動作', '權限'); Widths = @(50, 28, 10, 14); Rows = @() }
        @{ Name = '說明'; Header = @('項目', '說明'); Widths = @(18, 100)
            Rows = @(
                , @('使用方式', '在要用的工作表從第 2 列開始填資料（第 1 列標題不要改），不需要的工作表可以刪除或留空。匯入時會先預覽，確認後輸入 YES 才會執行。')
                , @('必填欄位', '標題有 * 的欄位必填。OU 空白時，匯入時可以指定一個預設 OU。')
                , @('OU', '可以用 / 分隔，由上往下寫（和 AD 樹狀圖相同），例如 台北/財務部/帳號；也可以填完整的 DN，例如 OU=帳號,OU=財務部,OU=台北,DC=example,DC=com')
                , @('群組 範圍', '全域 / 網域本機 / 萬用（空白 = 全域）')
                , @('群組 類型', '安全性 / 發佈（空白 = 安全性）')
                , @('描述 / 附註', '會寫入 AD 物件的「描述」與「附註」欄位，可以空白')
                , @('成員 / 加入群組', '可填多個帳號或群組，用 ; 或 , 分隔。成員可以是使用者、群組或電腦（電腦填名稱即可）。')
                , @('使用者 帳號', '最多 20 個字元，不能包含 " / \ [ ] : ; | = , + * ? < > @')
                , @('顯示名稱', '空白時使用「姓 + 名」')
                , @('UPN', '空白時使用「帳號@網域」')
                , @('主管', '填主管的帳號；主管若也是這次新增的人，必須排在前面的列')
                , @('帳號到期日', '格式例如 2026-12-31，表示可以使用到當天結束；空白 = 永不到期')
                , @('啟用', '是 / 否（空白 = 是）')
                , @('初始密碼', '匯入時輸入一組共用的初始密碼（不會存在任何檔案），使用者第一次登入時必須變更')
                , @('已存在的物件', '群組或帳號已存在時會略過，不會修改既有物件；但仍會處理該列要加入的成員 / 群組')
                , @('群組成員 / 移除成員', '每一列填一個群組和一個成員')
                , @('搬移 物件', '填帳號（電腦可以只填名稱）、名稱或 DN；可以搬移使用者、群組、電腦')
                , @('搬移 目前 OU', '可以空白。有填但物件不在這個 OU 時，會自動查出實際位置，並詢問你要不要照實際位置搬移')
                , @('搬移 目標 OU', '要搬到哪個 OU，寫法和其他 OU 欄位相同')
                , @('資料夾權限 資料夾', '完整路徑，例如 \\fileserver\share\財務部。不允許修改磁碟根目錄與系統資料夾。')
                , @('資料夾權限 帳戶', '群組、使用者或電腦的帳號，可填多個，用 ; 分隔。建議設定給群組，之後只要調整群組成員。這次新增的群組也可以用。')
                , @('資料夾權限 動作', '新增 / 變更 / 移除（空白 = 新增）。帳戶已經有權限時，新增會改成變更；移除會拿掉這個帳戶在此資料夾上的全部允許權限。')
                , @('資料夾權限 權限', '讀取 / 修改 / 完全控制（移除時不用填）。讀取包含開啟檔案、列出資料夾與執行；會套用到此資料夾、子資料夾及檔案。')
            ) }
    )
    New-XlsxWorkbook -Path $Path -Sheets $sheets
    Write-QueryLog -Action '產生匯入範本' -Target $Path
    return $Path
}

function New-XlsxWorkbook {
    <# 寫出 .xlsx（每個工作表：Name、Header、Rows、Widths；第 1 列為粗體標題並凍結） #>
    param([Parameter(Mandatory)][string]$Path, [Parameter(Mandatory)][object[]]$Sheets)
    Add-Type -AssemblyName System.IO.Compression -ErrorAction SilentlyContinue
    Add-Type -AssemblyName System.IO.Compression.FileSystem -ErrorAction SilentlyContinue
    $dir = Split-Path -Path $Path -Parent
    if ($dir -and -not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $fs = [System.IO.File]::Open($Path, [System.IO.FileMode]::Create, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)
    $zip = New-Object System.IO.Compression.ZipArchive($fs, [System.IO.Compression.ZipArchiveMode]::Create)
    try {
        $utf8 = New-Object System.Text.UTF8Encoding($false)
        $write = {
            param($name, $content)
            $e = $zip.CreateEntry($name)
            $w = New-Object System.IO.StreamWriter($e.Open(), $utf8)
            try { $w.Write($content) } finally { $w.Dispose() }
        }
        $ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
        for ($i = 1; $i -le $sheets.Count; $i++) { $ct += "<Override PartName=`"/xl/worksheets/sheet$i.xml`" ContentType=`"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml`"/>" }
        $ct += '</Types>'
        & $write '[Content_Types].xml' $ct
        & $write '_rels/.rels' '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'
        $wbx = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
        $relx = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        for ($i = 1; $i -le $sheets.Count; $i++) {
            $wbx += "<sheet name=`"$(ConvertTo-XmlText $sheets[$i - 1].Name)`" sheetId=`"$i`" r:id=`"rId$i`"/>"
            $relx += "<Relationship Id=`"rId$i`" Type=`"http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet`" Target=`"worksheets/sheet$i.xml`"/>"
        }
        $n = $sheets.Count + 1
        $relx += "<Relationship Id=`"rId$n`" Type=`"http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles`" Target=`"styles.xml`"/></Relationships>"
        & $write 'xl/workbook.xml' ($wbx + '</sheets></workbook>')
        & $write 'xl/_rels/workbook.xml.rels' $relx
        & $write 'xl/styles.xml' '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Microsoft JhengHei"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Microsoft JhengHei"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2B579A"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
        for ($i = 1; $i -le $sheets.Count; $i++) {
            $sh = $sheets[$i - 1]
            & $write "xl/worksheets/sheet$i.xml" (New-SheetXml -Header $sh.Header -Rows $sh.Rows -Widths $sh.Widths)
        }
    }
    finally {
        $zip.Dispose()
        $fs.Dispose()
    }
}

# ---------------------------------------------------------------------------
# 4. 變更預覽（dry run）—— 這一段只會「查詢」AD，不會修改任何東西
# ---------------------------------------------------------------------------
# 執行順序：搬移放在 AD 變更的最後，前面的成員變更才能用搬移前的 DN；
# 資料夾權限排在全部 AD 變更之後，這次新增的群組才能拿來設定權限
$script:ActionOrder = @{ '新增群組' = 1; '新增使用者' = 2; '加入成員' = 3; '移除成員' = 4; '刪除使用者' = 5; '刪除群組' = 6; '搬移物件' = 7
    '新增權限' = 8; '變更權限' = 8; '移除權限' = 8; '還原權限' = 8 }
$script:InvalidSamChars = '["/\\\[\]:;|=,+*?<>@]'

function New-PlanContext {
    <#
        建立一次「變更預覽」用的工作狀態，記錄這次要新增的物件、已查過的 AD 資料（快取）等，
        避免同一個物件重複查詢 AD。
        參數 Password：新帳號的初始密碼；DefaultOU：沒有填 OU 時使用的預設 OU
    #>
    param([securestring]$Password, [string]$DefaultOU)
    @{
        Password   = $Password
        DefaultOU  = $DefaultOU
        Planned    = @{}      # 這次要新增的物件：帳號（小寫）→ @{ Class; Sam; Name; DN; Order }
        PlannedCN  = @{}      # "OU|名稱" → 來源（避免同一個 OU 內新增兩個同名物件）
        Items      = New-Object System.Collections.Generic.List[object]
        MemberRows = New-Object System.Collections.Generic.List[object]
        Principal  = @{}
        Container  = @{}
        Members    = @{}
        Upn        = @{}
        Domain     = $null    # @{ DN; DNS; NetBIOS }
        OUPath     = @{}      # OU 欄位文字 → 轉換結果
        Folder     = @{}      # 資料夾路徑（小寫）→ 目前的權限（Get-FolderInfo）
        OperatorSids = $null  # 目前登入者與所屬群組的 SID
        CountSeconds = 0.0    # 計算資料夾項目數已經花了幾秒（整份預覽最多花 20 秒）
        Policy     = $null
        PolicyRead = $false
        Order      = 0
    }
}

function New-PlanItem {
    <#
        建立預覽清單中的一筆項目，並依情況決定預覽結果：
        有錯誤 → 「錯誤」、有略過原因 → 「略過」、其他 → 「將執行」。
        參數 Data：執行時需要的資料（例如要建立的名稱、OU、成員 DN），由 Invoke-ADChangeItem 使用
    #>
    param([string]$Source, [string]$Action, [string]$Target, [string]$Detail, [string[]]$Errors = @(), [string]$Skip = '', [string]$Note = '', [hashtable]$Data = @{})
    $status = '將執行'; $reason = $Note
    if ($Errors.Count -gt 0) { $status = '錯誤'; $reason = ($Errors -join '；') }
    elseif ($Skip) { $status = '略過'; $reason = $Skip }
    [pscustomobject]@{
        No = 0; Source = $Source; Action = $Action; Target = $Target; Detail = $Detail
        Status = $status; Reason = $reason; Data = $Data; Result = ''; Message = ''
    }
}

function Split-NameList {
    <#
        把「alice;bob、carol」這類多個名稱的文字拆成陣列；分隔符號可用 ; , ；，、 或換行。
    #>
    param([string]$Text)
    @("$Text" -split '[;,；，、\r\n]+' | ForEach-Object { $_.Trim() } | Where-Object { $_ })
}

function Find-ADPrincipal {
    <# 用帳號找 AD 物件（使用者、群組、電腦）；找不到再看是不是這次要新增的。回傳 $null 表示都找不到 #>
    param($Ctx, [string]$Name)
    $sam = Get-SamFromInput $Name
    if (-not $sam) { return $null }
    $key = $sam.ToLowerInvariant()
    if (-not $Ctx.Principal.ContainsKey($key)) {
        $srv = Get-ADServerParam
        $found = $null
        $props = @('sAMAccountName', 'objectClass', 'objectGUID', 'displayName', 'name', 'distinguishedName', 'objectSid', 'groupType')
        try {
            if ($sam -match '^(CN|OU)=') {
                $found = Get-ADObject -Identity $sam -Properties $props @srv -ErrorAction Stop
            }
            else {
                $found = Get-ADObject -Filter "sAMAccountName -eq '$(ConvertTo-LdapFilterValue $sam)'" -Properties $props @srv -ErrorAction Stop | Select-Object -First 1
                if (-not $found -and -not $sam.EndsWith('$')) {
                    $found = Get-ADObject -Filter "sAMAccountName -eq '$(ConvertTo-LdapFilterValue ($sam + '$'))'" -Properties $props @srv -ErrorAction Stop | Select-Object -First 1
                }
            }
        }
        catch { $found = $null }
        $Ctx.Principal[$key] = if ($found) {
            @{ Exists = $true; Class = [string](@($found.objectClass)[-1]); Sam = [string]$found.sAMAccountName; DN = [string]$found.distinguishedName
                Name = [string]$found.name; Guid = [string]$found.objectGUID; Sid = [string]$found.objectSid
                # groupType 的最高位元是「安全性群組」；沒有這個位元（正數）就是發佈群組
                IsDistribution = [bool]($null -ne $found.groupType -and [int]$found.groupType -gt 0) }
        }
        else { $null }
    }
    if ($Ctx.Principal[$key]) { return $Ctx.Principal[$key] }
    if ($Ctx.Planned.ContainsKey($key)) { return $Ctx.Planned[$key] }
    return $null
}

function Test-ADContainer {
    <# OU / 容器是否存在 #>
    param($Ctx, [string]$DN)
    if (-not $Ctx.Container.ContainsKey($DN)) {
        $srv = Get-ADServerParam
        $ok = $false
        try { $o = Get-ADObject -Identity $DN @srv -ErrorAction Stop; $ok = [bool]$o } catch { $ok = $false }
        $Ctx.Container[$DN] = $ok
    }
    return $Ctx.Container[$DN]
}

function Test-NameConflict {
    <# OU 內是否已有同名物件（CN 不能重複） #>
    param($Ctx, [string]$Name, [string]$Path)
    $srv = Get-ADServerParam
    try {
        $o = Get-ADObject -Filter "Name -eq '$(ConvertTo-LdapFilterValue $Name)'" -SearchBase $Path -SearchScope OneLevel @srv -ErrorAction Stop | Select-Object -First 1
        return [bool]$o
    }
    catch { return $false }
}

function Get-DirectMemberSet {
    <#
        取得群組目前的直接成員（DN 集合，不分大小寫），用來判斷「已經是成員」或「不是成員」。
        同一次預覽中會快取，避免重複查詢。
    #>
    param($Ctx, [string]$GroupDN)
    if (-not $Ctx.Members.ContainsKey($GroupDN)) {
        $srv = Get-ADServerParam
        $set = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
        try {
            $g = Get-ADGroup -Identity $GroupDN -Properties member @srv -ErrorAction Stop
            foreach ($m in @($g.member)) { if ($m) { [void]$set.Add([string]$m) } }
        }
        catch { Write-Verbose "讀取群組成員失敗：$GroupDN" }
        $Ctx.Members[$GroupDN] = $set
    }
    return , $Ctx.Members[$GroupDN]
}

function Get-DomainInfo {
    <# 網域的 DN（DC=corp,DC=local）、DNS 名稱（corp.local）與 NetBIOS 名稱（CORP） #>
    param($Ctx)
    if (-not $Ctx.Domain) {
        $srv = Get-ADServerParam
        try {
            $d = Get-ADDomain @srv -ErrorAction Stop
            $Ctx.Domain = @{ DN = [string]$d.DistinguishedName; DNS = [string]$d.DNSRoot; NetBIOS = [string]$d.NetBIOSName }
        }
        catch { $Ctx.Domain = @{ DN = ''; DNS = ''; NetBIOS = '' } }
    }
    return $Ctx.Domain
}

function Get-UpnSuffix {
    <#
        新帳號沒有填 UPN 時使用的網域後綴，例如 corp.local（帳號@corp.local）。
    #>
    param($Ctx)
    return (Get-DomainInfo $Ctx).DNS
}

function ConvertTo-DNValue {
    <# DN 中名稱的特殊字元要在前面加 \（例如 研發, 一部 → 研發\, 一部） #>
    param([string]$Text)
    return ($Text -replace '([\\,+"<>;=#])', '\$1')
}

function Resolve-OUPath {
    <#
    .SYNOPSIS
        把 OU 欄位轉成 DN。可以填：
          - 完整 DN：OU=帳號,OU=財務部,OU=台北,DC=corp,DC=local（照原樣使用）
          - 用 / 分隔的路徑，由上往下寫（和 AD 樹狀圖相同）：台北/財務部/帳號
            開頭可加網域名稱（corp.local/台北/財務部/帳號），也可以用 \ 分隔
        路徑會逐層查詢：每一層先找 OU，找不到再找同名的內建容器（例如 Users）。
        回傳 @{ DN; Display; Error }（只查詢 AD，不會修改）
    #>
    param($Ctx, [string]$Text)
    $t = "$Text".Trim()
    if (-not $t) { return @{ DN = ''; Display = ''; Error = '' } }
    if ($t -match '^(OU|CN|DC)\s*=') { return @{ DN = $t; Display = $t; Error = '' } }
    $key = $t.ToLowerInvariant()
    if ($Ctx.OUPath.ContainsKey($key)) { return $Ctx.OUPath[$key] }

    $segs = @($t -split '[/\\]' | ForEach-Object { $_.Trim() } | Where-Object { $_ })
    $dom = Get-DomainInfo $Ctx
    $result = $null
    if (-not $dom.DN) {
        $result = @{ DN = ''; Display = $t; Error = '無法取得網域名稱，請改填完整的 DN（例如 OU=帳號,OU=財務部,DC=corp,DC=local）' }
    }
    else {
        if ($segs.Count -gt 0 -and $dom.DNS -and $segs[0] -ieq $dom.DNS) { $segs = @($segs | Select-Object -Skip 1) }
        if ($segs.Count -eq 0) {
            $result = @{ DN = ''; Display = $t; Error = 'OU 路徑是空的' }
        }
        else {
            $parent = $dom.DN
            $err = ''
            $walked = @()
            foreach ($seg in $segs) {
                $walked += $seg
                $v = ConvertTo-DNValue $seg
                $ou = "OU=$v,$parent"
                $cn = "CN=$v,$parent"
                if ($err) { $parent = $ou; continue }
                if (Test-ADContainer $Ctx $ou) { $parent = $ou }
                elseif (Test-ADContainer $Ctx $cn) { $parent = $cn }
                else {
                    $err = "找不到「$seg」這一層（$($walked -join '/')）"
                    $parent = $ou
                }
            }
            $result = @{ DN = $parent; Display = ($segs -join '/'); Error = $err }
        }
    }
    $Ctx.OUPath[$key] = $result
    return $result
}

function ConvertFrom-SecurePlain {
    <#
        把 SecureString 轉回一般文字，只用在「比對兩次輸入的密碼」與「檢查密碼原則」，不會存檔或顯示。
    #>
    param([securestring]$Secure)
    if (-not $Secure) { return '' }
    return (New-Object System.Net.NetworkCredential('', $Secure)).Password
}

function Test-PasswordPolicy {
    <# 依網域預設密碼原則檢查初始密碼；回傳不符合的原因（空陣列 = 通過） #>
    param($Ctx, [securestring]$Password, [string]$Sam, [string]$DisplayName)
    if (-not $Ctx.PolicyRead) {
        $Ctx.PolicyRead = $true
        $srv = Get-ADServerParam
        try { $Ctx.Policy = Get-ADDefaultDomainPasswordPolicy @srv -ErrorAction Stop } catch { $Ctx.Policy = $null }
    }
    $problems = New-Object System.Collections.Generic.List[string]
    $plain = ConvertFrom-SecurePlain $Password
    try {
        $min = 7; $complex = $true
        if ($Ctx.Policy) { $min = [int]$Ctx.Policy.MinPasswordLength; $complex = [bool]$Ctx.Policy.ComplexityEnabled }
        if ($plain.Length -lt $min) { $problems.Add("密碼至少要 $min 個字元") }
        if ($complex) {
            $kinds = 0
            if ($plain -cmatch '[A-Z]') { $kinds++ }
            if ($plain -cmatch '[a-z]') { $kinds++ }
            if ($plain -match '[0-9]') { $kinds++ }
            if ($plain -match '[^A-Za-z0-9]') { $kinds++ }
            if ($kinds -lt 3) { $problems.Add('密碼需包含大寫、小寫、數字、符號其中 3 種') }
            if ($Sam.Length -ge 3 -and $plain.IndexOf($Sam, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) { $problems.Add('密碼不能包含帳號名稱') }
            foreach ($tok in @("$DisplayName" -split '[,\.\-_#\s]+')) {
                if ($tok.Length -ge 3 -and $plain.IndexOf($tok, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) { $problems.Add('密碼不能包含姓名中連續 3 個以上的字'); break }
            }
        }
    }
    finally { $plain = $null }
    return $problems.ToArray()
}

function ConvertTo-GroupScopeValue {
    <#
        把 Excel 填的群組範圍轉成 AD 的值：全域 → Global、網域本機 → DomainLocal、萬用 → Universal。
        空白時為 Global；無法辨識時回傳 $null（預覽會顯示錯誤）。
    #>
    param([string]$Text)
    switch -Regex ("$Text".Trim()) {
        '^$'                                  { return 'Global' }
        '^(全域|global)$'                     { return 'Global' }
        '^(網域本機|本機|domainlocal|domain local)$' { return 'DomainLocal' }
        '^(萬用|universal)$'                  { return 'Universal' }
    }
    return $null
}

function ConvertTo-GroupCategoryValue {
    <#
        把 Excel 填的群組類型轉成 AD 的值：安全性 → Security、發佈 → Distribution。
        空白時為 Security；無法辨識時回傳 $null。
    #>
    param([string]$Text)
    switch -Regex ("$Text".Trim()) {
        '^$'                             { return 'Security' }
        '^(安全性|安全|security)$'       { return 'Security' }
        '^(發佈|通訊群組|distribution)$' { return 'Distribution' }
    }
    return $null
}

function ConvertTo-BoolValue {
    <#
        把「是 / 否」「Y / N」「true / false」等文字轉成 $true / $false；
        空白時回傳 Default；無法辨識時回傳 $null。
    #>
    param([string]$Text, [bool]$Default = $true)
    switch -Regex ("$Text".Trim()) {
        '^$'                           { return $Default }
        '^(是|y|yes|true|1|啟用)$'     { return $true }
        '^(否|n|no|false|0|停用)$'     { return $false }
    }
    return $null
}

function Add-GroupPlan {
    <#
        預覽「新增群組」：逐列檢查名稱、帳號、範圍、類型、OU，以及群組是否已存在、OU 內是否有同名物件。
        通過的列標示「將執行」，並把「成員」「加入到群組」欄位轉成加入成員的項目。
        參數 Ctx：New-PlanContext 建立的狀態；Rows：ConvertTo-FieldRows 轉換後的資料列
    #>
    param($Ctx, [object[]]$Rows)
    $seen = @{}
    $scopeText = @{ Global = '全域'; DomainLocal = '網域本機'; Universal = '萬用' }
    $catText = @{ Security = '安全性'; Distribution = '發佈' }
    foreach ($r in $Rows) {
        $errors = New-Object System.Collections.Generic.List[string]
        # (1) 讀取這一列：帳號沒填時用群組名稱；OU 沒填時用預設 OU，並把「台北/財務部」這類寫法轉成 DN
        $name = "$($r.Name)".Trim()
        $sam = if ("$($r.SamAccountName)".Trim()) { "$($r.SamAccountName)".Trim() } else { $name }
        $ouText = if ("$($r.Path)".Trim()) { "$($r.Path)".Trim() } else { "$($Ctx.DefaultOU)" }
        $ouInfo = Resolve-OUPath $Ctx $ouText
        $path = $ouInfo.DN
        $scope = ConvertTo-GroupScopeValue $r.Scope
        $cat = ConvertTo-GroupCategoryValue $r.Category

        # (2) 檢查欄位格式（名稱、帳號字元與長度、範圍、類型、OU 是否存在）
        if (-not $name) { $errors.Add('群組名稱是空的') }
        elseif ($name.Length -gt 64) { $errors.Add('群組名稱超過 64 個字（AD 的名稱上限）') }
        if ($sam -match $script:InvalidSamChars) { $errors.Add('帳號含有不允許的字元（" / \ [ ] : ; | = , + * ? < > @）') }
        if ($sam.Length -gt 64) { $errors.Add('帳號超過 64 個字元') }
        if (-not $scope) { $errors.Add("範圍「$($r.Scope)」無法辨識（全域 / 網域本機 / 萬用）") }
        if (-not $cat) { $errors.Add("類型「$($r.Category)」無法辨識（安全性 / 發佈）") }
        if (-not $ouText) { $errors.Add('沒有指定 OU') }
        elseif ($ouInfo.Error) { $errors.Add("OU 有誤：$($ouInfo.Display)，$($ouInfo.Error)") }
        elseif (-not (Test-ADContainer $Ctx $path)) { $errors.Add("OU 不存在：$path") }
        # (3) 同一次匯入中，帳號不能重複
        $key = $sam.ToLowerInvariant()
        if ($sam -and $seen.ContainsKey($key)) { $errors.Add("與 $($seen[$key]) 重複") }
        if ($sam) { $seen[$key] = $r.Source }

        # (4) 查詢 AD：群組已存在就略過（不修改既有群組）；帳號被其他物件用掉或 OU 內有同名物件就是錯誤
        $skip = ''
        if ($errors.Count -eq 0) {
            $existing = Find-ADPrincipal $Ctx $sam
            if ($existing -and $existing.Exists) {
                if ($existing.Class -eq 'group') { $skip = '群組已存在（不會變更既有群組）' }
                else { $errors.Add("帳號「$sam」已被其他物件（$($existing.Class)）使用") }
            }
            elseif ($Ctx.PlannedCN.ContainsKey("$path|$name".ToLowerInvariant()) -or (Test-NameConflict -Ctx $Ctx -Name $name -Path $path)) {
                $errors.Add("這個 OU 中已有名稱為「$name」的物件")
            }
        }

        # (5) 組出預覽「內容」欄的說明，建立預覽項目（Data 是執行時傳給 New-ADGroup 的資料）
        $parts = @("OU：$(if ($ouInfo.Display) { $ouInfo.Display } else { $path })")
        if ($scope) { $parts += "範圍：$($scopeText[$scope])" }
        if ($cat) { $parts += "類型：$($catText[$cat])" }
        if ($r.Description) { $parts += "描述：$($r.Description)" }
        if ($r.Info) { $parts += "附註：$($r.Info)" }
        $item = New-PlanItem -Source $r.Source -Action '新增群組' -Target $(if ($sam -ne $name) { "$name（$sam）" } else { $name }) -Detail ($parts -join '；') -Errors $errors.ToArray() -Skip $skip -Data @{
            Name = $name; SamAccountName = $sam; Path = $path; GroupScope = $scope; GroupCategory = $cat
            DisplayName = "$($r.DisplayName)".Trim(); Description = "$($r.Description)".Trim(); Info = "$($r.Info)".Trim()
            # 以下只給預覽畫面顯示用
            OUText = $(if ($path -and -not $ouInfo.Error) { ConvertTo-OUPathText $path } else { $ouText })
            ScopeText = $(if ($scope) { $scopeText[$scope] } else { "$($r.Scope)" }); CategoryText = $(if ($cat) { $catText[$cat] } else { "$($r.Category)" })
        }
        $Ctx.Items.Add($item)
        # (6) 記下這次要新增的群組：後面的「加入成員」與同名檢查會用到
        if ($item.Status -eq '將執行') {
            $Ctx.Order++
            $Ctx.Planned[$key] = @{ Exists = $false; Class = 'group'; Sam = $sam; Name = $name; DN = "CN=$name,$path"; Order = $Ctx.Order; Sid = ''; IsDistribution = ($cat -eq 'Distribution') }
            $Ctx.PlannedCN["$path|$name".ToLowerInvariant()] = $r.Source
        }
        # (7) 這一列的「成員」「加入到群組」欄位轉成加入成員的項目（之後由 Add-MembershipPlan 檢查）
        if ($item.Status -ne '錯誤') {
            foreach ($m in (Split-NameList $r.Members)) { $Ctx.MemberRows.Add([pscustomobject]@{ Source = $r.Source; Group = $sam; Member = $m }) }
            foreach ($g in (Split-NameList $r.MemberOf)) { $Ctx.MemberRows.Add([pscustomobject]@{ Source = $r.Source; Group = $g; Member = $sam }) }
        }
    }
}

function Add-UserPlan {
    <#
        預覽「新增使用者」：逐列檢查帳號格式、OU、UPN、Email、啟用、到期日、主管，
        以及帳號 / UPN 是否已被使用、OU 內是否有同名物件、初始密碼是否符合網域原則。
        通過的列標示「將執行」，並把「加入群組」欄位轉成加入成員的項目。
    #>
    param($Ctx, [object[]]$Rows)
    $seen = @{}
    $seenUpn = @{}
    foreach ($r in $Rows) {
        $errors = New-Object System.Collections.Generic.List[string]
        # (1) 讀取這一列：顯示名稱沒填時用「姓 + 名」，再沒有就用帳號；OU 轉成 DN
        $sam = Get-SamFromInput "$($r.SamAccountName)"
        $given = "$($r.GivenName)".Trim(); $sur = "$($r.Surname)".Trim()
        $display = "$($r.DisplayName)".Trim()
        if (-not $display) { $display = ("$sur$given").Trim() }
        if (-not $display) { $display = $sam }
        $ouText = if ("$($r.Path)".Trim()) { "$($r.Path)".Trim() } else { "$($Ctx.DefaultOU)" }
        $ouInfo = Resolve-OUPath $Ctx $ouText
        $path = $ouInfo.DN

        # (2) 檢查帳號、顯示名稱、OU 格式
        if ($display.Length -gt 64) { $errors.Add('顯示名稱超過 64 個字（AD 的名稱上限）') }
        if (-not $sam) { $errors.Add('帳號是空的') }
        elseif ($sam -match $script:InvalidSamChars) { $errors.Add('帳號含有不允許的字元（" / \ [ ] : ; | = , + * ? < > @）') }
        elseif ($sam.Length -gt 20) { $errors.Add('帳號超過 20 個字元') }
        elseif ($sam.EndsWith('.')) { $errors.Add('帳號不能以「.」結尾') }
        if (-not $ouText) { $errors.Add('沒有指定 OU') }
        elseif ($ouInfo.Error) { $errors.Add("OU 有誤：$($ouInfo.Display)，$($ouInfo.Error)") }
        elseif (-not (Test-ADContainer $Ctx $path)) { $errors.Add("OU 不存在：$path") }

        # (3) UPN 沒填時自動產生「帳號@網域」；檢查 UPN、Email、啟用、到期日的格式
        $upn = "$($r.UserPrincipalName)".Trim()
        if (-not $upn -and $sam) {
            $suffix = Get-UpnSuffix $Ctx
            if ($suffix) { $upn = "$sam@$suffix" }
        }
        if ($upn -and $upn -notmatch '^[^@\s]+@[^@\s]+$') { $errors.Add("UPN 格式不正確：$upn") }
        if ($r.EmailAddress -and "$($r.EmailAddress)" -notmatch '^[^@\s]+@[^@\s]+\.[^@\s]+$') { $errors.Add("Email 格式不正確：$($r.EmailAddress)") }

        $enabled = ConvertTo-BoolValue $r.Enabled $true
        if ($null -eq $enabled) { $errors.Add("啟用欄位「$($r.Enabled)」無法辨識（是 / 否）") }

        $expires = $null; $expireText = ''
        if ("$($r.AccountExpirationDate)".Trim()) {
            $d = [datetime]::MinValue
            $formats = [string[]]@('yyyy-MM-dd', 'yyyy/MM/dd', 'yyyy-M-d', 'yyyy/M/d', 'yyyy-MM-dd HH:mm', 'yyyy/MM/dd HH:mm')
            if ([datetime]::TryParseExact("$($r.AccountExpirationDate)".Trim(), $formats, [System.Globalization.CultureInfo]::InvariantCulture, [System.Globalization.DateTimeStyles]::None, [ref]$d)) {
                # AD 的到期日是「到這個時間點就失效」；填 12/31 表示 12/31 當天還能用，所以設成隔天 0 點
                $expires = $d.Date.AddDays(1); $expireText = "到期：可使用到 $($d.ToString('yyyy-MM-dd'))"
            }
            else { $errors.Add("帳號到期日「$($r.AccountExpirationDate)」格式不正確（例如 2026-12-31）") }
        }

        # (4) 同一次匯入中，帳號與 UPN 不能重複
        $key = "$sam".ToLowerInvariant()
        if ($sam -and $seen.ContainsKey($key)) { $errors.Add("與 $($seen[$key]) 重複") }
        if ($sam) { $seen[$key] = $r.Source }
        if ($upn) {
            $uk = $upn.ToLowerInvariant()
            if ($seenUpn.ContainsKey($uk)) { $errors.Add("UPN 與 $($seenUpn[$uk]) 重複") }
            $seenUpn[$uk] = $r.Source
        }

        # (5) 主管必須是已存在的使用者，或這次匯入中排在前面的新使用者
        $managerRef = ''
        if ("$($r.Manager)".Trim()) {
            $mgr = Find-ADPrincipal $Ctx $r.Manager
            if (-not $mgr -or $mgr.Class -ne 'user') { $errors.Add("找不到主管帳號：$($r.Manager)") }
            elseif (-not $mgr.Exists) { $managerRef = $mgr.Sam }   # 主管也是這次新增的（排在前面），執行時已建立
            else { $managerRef = $mgr.DN }
        }

        # (6) 查詢 AD：帳號已存在就略過（不修改既有帳號）；UPN 被用掉、OU 內同名、初始密碼不符合原則都是錯誤
        $skip = ''
        if ($errors.Count -eq 0) {
            $existing = Find-ADPrincipal $Ctx $sam
            if ($existing -and $existing.Exists) {
                if ($existing.Class -eq 'user' -or $existing.Class -eq 'inetOrgPerson') { $skip = '帳號已存在（不會變更既有帳號）' }
                else { $errors.Add("帳號「$sam」已被其他物件（$($existing.Class)）使用") }
            }
            else {
                if ($upn -and -not $Ctx.Upn.ContainsKey($upn)) {
                    $srv = Get-ADServerParam
                    try { $Ctx.Upn[$upn] = [bool](Get-ADUser -Filter "UserPrincipalName -eq '$(ConvertTo-LdapFilterValue $upn)'" @srv -ErrorAction Stop | Select-Object -First 1) }
                    catch { $Ctx.Upn[$upn] = $false }
                }
                if ($upn -and $Ctx.Upn[$upn]) { $errors.Add("UPN「$upn」已被其他帳號使用") }
                if ($Ctx.PlannedCN.ContainsKey("$path|$display".ToLowerInvariant()) -or (Test-NameConflict -Ctx $Ctx -Name $display -Path $path)) {
                    $errors.Add("這個 OU 中已有名稱為「$display」的物件（可修改顯示名稱）")
                }
                if (-not $Ctx.Password) { $errors.Add('沒有輸入初始密碼') }
                else {
                    foreach ($p in (Test-PasswordPolicy -Ctx $Ctx -Password $Ctx.Password -Sam $sam -DisplayName $display)) { $errors.Add("初始密碼不符合網域原則：$p") }
                }
            }
        }

        # (7) 組出預覽「內容」欄的說明，建立預覽項目（Data 是執行時傳給 New-ADUser 的資料）
        $parts = @("OU：$(if ($ouInfo.Display) { $ouInfo.Display } else { $path })")
        if ($upn) { $parts += "UPN：$upn" }
        foreach ($f in @(@('部門', $r.Department), @('職稱', $r.Title), @('Email', $r.EmailAddress), @('主管', $r.Manager), @('描述', $r.Description), @('附註', $r.Info))) {
            if ("$($f[1])".Trim()) { $parts += "$($f[0])：$($f[1])" }
        }
        if ($expireText) { $parts += $expireText }
        if ($enabled -eq $false) { $parts += '建立後停用' }
        $item = New-PlanItem -Source $r.Source -Action '新增使用者' -Target "$display（$sam）" -Detail ($parts -join '；') -Errors $errors.ToArray() -Skip $skip -Data @{
            Name = $display; SamAccountName = $sam; UserPrincipalName = $upn; Path = $path; GivenName = $given; Surname = $sur; DisplayName = $display
            EmailAddress = "$($r.EmailAddress)".Trim(); Department = "$($r.Department)".Trim(); Title = "$($r.Title)".Trim(); Company = "$($r.Company)".Trim()
            Office = "$($r.Office)".Trim(); OfficePhone = "$($r.OfficePhone)".Trim(); MobilePhone = "$($r.MobilePhone)".Trim(); EmployeeID = "$($r.EmployeeID)".Trim()
            Manager = $managerRef; Description = "$($r.Description)".Trim(); Info = "$($r.Info)".Trim(); AccountExpirationDate = $expires; Enabled = $enabled
            # 以下只給預覽畫面顯示用
            OUText = $(if ($path -and -not $ouInfo.Error) { ConvertTo-OUPathText $path } else { $ouText })
            ManagerText = "$($r.Manager)".Trim(); ExpireText = $(if ($expires) { $expires.AddDays(-1).ToString('yyyy-MM-dd') } else { '' })
        }
        $Ctx.Items.Add($item)
        # (8) 記下這次要新增的使用者，並把「加入群組」欄位轉成加入成員的項目
        if ($item.Status -eq '將執行') {
            $Ctx.Order++
            $Ctx.Planned[$key] = @{ Exists = $false; Class = 'user'; Sam = $sam; Name = $display; DN = "CN=$display,$path"; Order = $Ctx.Order; Sid = ''; IsDistribution = $false }
            $Ctx.PlannedCN["$path|$display".ToLowerInvariant()] = $r.Source
        }
        if ($item.Status -ne '錯誤') {
            foreach ($g in (Split-NameList $r.MemberOf)) { $Ctx.MemberRows.Add([pscustomobject]@{ Source = $r.Source; Group = $g; Member = $sam }) }
        }
    }
}

function Add-MembershipPlan {
    <#
        預覽「加入成員」或「移除成員」：檢查群組與成員是否存在、是否已經是 / 不是成員、是否重複。
        群組或成員是這次才要新增的，會在建立之後再加入。
        參數 Mode：Add（加入）或 Remove（移除）
    #>
    param($Ctx, [object[]]$Rows, [ValidateSet('Add', 'Remove')][string]$Mode)
    $action = if ($Mode -eq 'Add') { '加入成員' } else { '移除成員' }
    $classText = @{ user = '使用者'; inetOrgPerson = '使用者'; group = '群組'; computer = '電腦'; foreignSecurityPrincipal = '外部安全主體' }
    $seen = @{}
    foreach ($r in $Rows) {
        $errors = New-Object System.Collections.Generic.List[string]
        $skip = ''; $note = ''
        $gName = "$($r.Group)".Trim(); $mName = "$($r.Member)".Trim()
        $g = $null; $m = $null
        if (-not $gName) { $errors.Add('群組是空的') }
        else {
            $g = Find-ADPrincipal $Ctx $gName
            if (-not $g) { $errors.Add("找不到群組：$gName") }
            elseif ($g.Class -ne 'group') { $errors.Add("「$gName」不是群組") }
        }
        if (-not $mName) { $errors.Add('成員是空的') }
        else {
            $m = Find-ADPrincipal $Ctx $mName
            if (-not $m) { $errors.Add("找不到成員：$mName") }
        }
        if ($g -and $m -and $g.Sam -ieq $m.Sam) { $errors.Add('群組不能加入自己') }

        $gLabel = if ($g) { $g.Sam } else { $gName }
        $mLabel = if ($m) { "$($m.Sam)（$($classText[$m.Class])）" } else { $mName }
        $key = "$gLabel|$(if ($m) { $m.Sam } else { $mName })".ToLowerInvariant()
        if ($errors.Count -eq 0 -and $seen.ContainsKey($key)) { $skip = "與 $($seen[$key]) 重複" }
        $seen[$key] = $r.Source

        if ($errors.Count -eq 0 -and -not $skip) {
            if ($g.Exists -and $m.Exists) {
                $set = Get-DirectMemberSet $Ctx $g.DN
                $isMember = $set.Contains($m.DN)
                if ($Mode -eq 'Add' -and $isMember) { $skip = '已經是成員' }
                if ($Mode -eq 'Remove' -and -not $isMember) { $skip = '不是這個群組的直接成員' }
            }
            elseif ($Mode -eq 'Remove') { $errors.Add('群組或成員還不存在，無法移除') }
            else { $note = '這次新增的，建立後再加入' }
        }
        $Ctx.Items.Add((New-PlanItem -Source $r.Source -Action $action -Target $gLabel -Detail "成員：$mLabel" -Errors $errors.ToArray() -Skip $skip -Note $note -Data @{
                    Group = $(if ($g -and $g.Exists) { $g.DN } elseif ($g) { $g.Sam } else { '' })
                    Member = $(if ($m -and $m.Exists) { $m.DN } elseif ($m) { $m.Sam } else { '' })
                    GroupSam = $(if ($g) { $g.Sam } else { $gName }); MemberSam = $(if ($m) { $m.Sam } else { $mName })
                    # 以下只給預覽畫面顯示用
                    MemberLabel = $mLabel; GroupIsNew = [bool]($g -and -not $g.Exists); MemberIsNew = [bool]($m -and -not $m.Exists)
                }))
    }
}

function Get-ParentDN {
    <# 去掉 DN 的第一段（物件本身），得到所在的 OU / 容器；會處理名稱中跳脫的字元 #>
    param([string]$DN)
    return ($DN -replace '^(?:[^,\\]|\\.)+,', '')
}

function ConvertTo-OUPathText {
    <# 把 DN 轉成好讀的路徑：OU=帳號,OU=財務部,OU=台北,DC=corp,DC=local → 台北/財務部/帳號 #>
    param([string]$DN)
    if (-not $DN) { return '' }
    $names = New-Object System.Collections.Generic.List[string]
    foreach ($part in [regex]::Split($DN, '(?<!\\),')) {
        if ($part.Trim() -match '^(?:OU|CN)=(.*)$') { $names.Insert(0, ($Matches[1] -replace '\\(.)', '$1')) }
    }
    if ($names.Count -eq 0) { return '（網域最上層）' }
    return ($names -join '/')
}

function Test-SameDN {
    <#
        比較兩個 DN 是否相同（不分大小寫，忽略逗號後的空白）。
    #>
    param([string]$A, [string]$B)
    if (-not $A -or -not $B) { return $false }
    return (($A -replace ',\s+', ',').Trim() -ieq ($B -replace ',\s+', ',').Trim())
}

function Find-MoveObject {
    <#
        找出要搬移的物件：可填 DN、ObjectGUID、帳號（電腦可省略結尾的 $）或名稱。
        回傳 @{ Object = @{ Name; Sam; DN; Guid; Class; Protected }; Error }（只查詢 AD）
    #>
    param($Ctx, [string]$Text)
    $srv = Get-ADServerParam
    $props = @('sAMAccountName', 'objectClass', 'objectGUID', 'name', 'distinguishedName', 'ProtectedFromAccidentalDeletion')
    $t = "$Text".Trim()
    $list = @()
    try {
        if ($t -match '^(CN|OU)=' -or $t -match '^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$') {
            $list = @(Get-ADObject -Identity $t -Properties $props @srv -ErrorAction Stop)
        }
        else {
            $sam = Get-SamFromInput $t
            $list = @(Get-ADObject -Filter "sAMAccountName -eq '$(ConvertTo-LdapFilterValue $sam)'" -Properties $props @srv -ErrorAction Stop)
            if ($list.Count -eq 0 -and -not $sam.EndsWith('$')) {
                $list = @(Get-ADObject -Filter "sAMAccountName -eq '$(ConvertTo-LdapFilterValue ($sam + '$'))'" -Properties $props @srv -ErrorAction Stop)
            }
            if ($list.Count -eq 0) {
                $list = @(Get-ADObject -Filter "Name -eq '$(ConvertTo-LdapFilterValue $t)'" -Properties $props @srv -ErrorAction Stop |
                    Where-Object { [string](@($_.objectClass)[-1]) -in 'user', 'inetOrgPerson', 'group', 'computer' })
            }
        }
    }
    catch { $list = @() }
    $list = @($list | Where-Object { $_ })
    if ($list.Count -eq 0) { return @{ Object = $null; Error = "找不到物件：$t" } }
    if ($list.Count -gt 1) {
        $where = @($list | ForEach-Object { ConvertTo-OUPathText (Get-ParentDN ([string]$_.distinguishedName)) }) -join '、'
        return @{ Object = $null; Error = "找到 $($list.Count) 個名稱為「$t」的物件（位置：$where），請改填帳號或 DN" }
    }
    $o = $list[0]
    return @{
        Object = @{
            Name = [string]$o.name; Sam = [string]$o.sAMAccountName; DN = [string]$o.distinguishedName; Guid = [string]$o.objectGUID
            Class = [string](@($o.objectClass)[-1]); Protected = [bool]$o.ProtectedFromAccidentalDeletion
        }
        Error  = ''
    }
}

function Add-MovePlan {
    <#
        搬移物件的預覽：查出物件實際所在的 OU。
        Excel 有填「目前 OU」但物件不在那裡時，標示為「需確認」，之後詢問使用者要不要照實際位置搬移。
    #>
    param($Ctx, [object[]]$Rows)
    $classText = @{ user = '使用者'; inetOrgPerson = '使用者'; group = '群組'; computer = '電腦' }
    $seen = @{}
    foreach ($r in $Rows) {
        $errors = New-Object System.Collections.Generic.List[string]
        $skip = ''; $confirm = ''
        $objText = "$($r.Object)".Trim()
        $srcText = "$($r.SourceOU)".Trim()
        $tgtText = "$($r.TargetOU)".Trim()
        $obj = $null
        $label = $objText

        if (-not $objText) { $errors.Add('物件是空的') }
        else {
            $found = Find-MoveObject $Ctx $objText
            if ($found.Error) {
                $plannedKey = (Get-SamFromInput $objText).ToLowerInvariant()
                if ($Ctx.Planned.ContainsKey($plannedKey)) { $errors.Add('這是這次要新增的物件，請直接在新增時填目標 OU') }
                else { $errors.Add($found.Error) }
            }
            else { $obj = $found.Object }
        }
        if ($obj) {
            $who = if ($obj.Sam -and $obj.Sam -ne $obj.Name) { "$($obj.Sam)，" } else { '' }
            $ct = if ($classText.ContainsKey($obj.Class)) { $classText[$obj.Class] } else { $obj.Class }
            $label = "$($obj.Name)（$who$ct）"
            if (-not $classText.ContainsKey($obj.Class)) { $errors.Add("不支援搬移這種物件（$($obj.Class)），只能搬移使用者、群組、電腦") }
            if ($obj.Protected) { $errors.Add('已開啟「防止意外刪除」，無法搬移（可在物件內容的「物件」頁籤取消勾選）') }
            if ($seen.ContainsKey($obj.Guid)) { $errors.Add("與 $($seen[$obj.Guid]) 重複") }
            else { $seen[$obj.Guid] = $r.Source }
        }

        $tgt = Resolve-OUPath $Ctx $tgtText
        if (-not $tgtText) { $errors.Add('沒有填目標 OU') }
        elseif ($tgt.Error) { $errors.Add("目標 OU 有誤：$($tgt.Display)，$($tgt.Error)") }
        elseif (-not (Test-ADContainer $Ctx $tgt.DN)) { $errors.Add("目標 OU 不存在：$($tgt.DN)") }

        $curParent = if ($obj) { Get-ParentDN $obj.DN } else { '' }
        $curText = ConvertTo-OUPathText $curParent
        $tgtPathText = if ($tgt.DN -and -not $tgt.Error) { ConvertTo-OUPathText $tgt.DN } else { $tgtText }

        if ($errors.Count -eq 0) {
            if (Test-SameDN $curParent $tgt.DN) { $skip = '已經在目標 OU' }
            elseif ((Test-NameConflict -Ctx $Ctx -Name $obj.Name -Path $tgt.DN) -or $Ctx.PlannedCN.ContainsKey("$($tgt.DN)|$($obj.Name)".ToLowerInvariant())) {
                $errors.Add("目標 OU 已有名稱為「$($obj.Name)」的物件")
            }
            elseif ($srcText) {
                $src = Resolve-OUPath $Ctx $srcText
                if ($src.Error -or -not $src.DN) { $confirm = "Excel 填的目前 OU「$srcText」不存在，物件實際在「$curText」" }
                elseif (-not (Test-SameDN $src.DN $curParent)) { $confirm = "Excel 填的目前 OU 是「$(ConvertTo-OUPathText $src.DN)」，但物件實際在「$curText」" }
            }
        }

        $detail = if ($obj) { "從 $curText → 到 $tgtPathText" } else { "到 $tgtPathText" }
        $item = New-PlanItem -Source $r.Source -Action '搬移物件' -Target $label -Detail $detail -Errors $errors.ToArray() -Skip $skip -Data @{
            Identity = $(if ($obj) { $obj.Guid } else { '' }); TargetPath = $tgt.DN; SourcePath = $curParent
            Name = $(if ($obj) { $obj.Name } else { $objText }); Sam = $(if ($obj) { $obj.Sam } else { '' })
            ActualText = $curText; TargetText = $tgtPathText
            SourceText = $(if ($srcText) { $s2 = Resolve-OUPath $Ctx $srcText; if ($s2.DN -and -not $s2.Error) { ConvertTo-OUPathText $s2.DN } else { $srcText } } else { '' })
        }
        if ($confirm -and $item.Status -eq '將執行') { $item.Status = '需確認'; $item.Reason = $confirm }
        $Ctx.Items.Add($item)
        if ($item.Status -eq '將執行' -or $item.Status -eq '需確認') {
            $Ctx.PlannedCN["$($tgt.DN)|$($obj.Name)".ToLowerInvariant()] = $r.Source
        }
    }
}

function Confirm-PendingMove {
    <#
        物件不在 Excel 填的「目前 OU」時，列出 Excel 填的位置與實際位置，
        詢問要不要照實際位置搬移（全部 / 全部不搬 / 逐筆確認）。只改變預覽狀態，不會修改 AD。
    #>
    param([object[]]$Plan)
    $pending = @($Plan | Where-Object Status -eq '需確認')
    if ($pending.Count -eq 0) { return }
    Write-Section "有 $($pending.Count) 筆物件不在 Excel 填的「目前 OU」"
    $wr = New-DiffWriter
    foreach ($p in $pending) {
        $d = $p.Data
        Write-DiffLine $wr @((New-DiffPart '  → ' 'Yellow'), (New-DiffPart $p.Target 'Yellow'), (New-DiffPart "  [$($p.Source)]" 'DarkGray')) | Out-Null
        Write-DiffFields $wr ([ordered]@{ 'Excel 填的目前 OU' = $d.SourceText; '實際所在 OU' = $d.ActualText; '要搬到' = $d.TargetText })
    }
    Write-Status '已幫你查出它們實際所在的 OU。要照實際位置搬到目標 OU 嗎？' -Level Warn
    Show-Options @('Y|全部照實際位置搬移', 'N|全部不搬（略過）', 'O|逐筆確認')
    $c = (Read-Choice '請選擇（直接按 Enter = 全部不搬）').ToUpperInvariant()
    foreach ($p in $pending) {
        $yes = $false
        if ($c -eq 'Y') { $yes = $true }
        elseif ($c -eq 'O') { $yes = Read-YesNo -Prompt "「$($p.Target)」目前在「$($p.Data.ActualText)」，要搬到「$($p.Data.TargetText)」嗎？" -Default $false }
        if ($yes) { $p.Status = '將執行'; $p.Reason = "已確認：從實際位置「$($p.Data.ActualText)」搬移" }
        else { $p.Status = '略過'; $p.Reason = "不在 Excel 填的 OU，選擇不搬（實際在「$($p.Data.ActualText)」）" }
    }
    Write-PlanSummary -Plan $Plan
}

function Complete-Plan {
    <#
        預覽完成：替每一筆項目編上序號，回傳預覽清單（陣列）。
    #>
    param($Ctx)
    $n = 0
    [object[]]$items = $Ctx.Items.ToArray()
    foreach ($i in $items) { $n++; $i.No = $n }
    return , $items
}

function New-ChangePlan {
    <#
    .SYNOPSIS
        建立變更計畫（預覽 / dry run）。只會查詢 AD 與讀取資料夾權限，驗證每一筆資料，不會修改任何東西。
        回傳每一筆的動作與預覽結果：將執行 / 略過 / 錯誤。
    #>
    [CmdletBinding()]
    param(
        [object[]]$GroupRows = @(),
        [object[]]$UserRows = @(),
        [object[]]$AddMemberRows = @(),
        [object[]]$RemoveMemberRows = @(),
        [object[]]$MoveRows = @(),
        [object[]]$PermissionRows = @(),
        [securestring]$Password,
        [string]$DefaultOU
    )
    $total = $GroupRows.Count + $UserRows.Count + $AddMemberRows.Count + $RemoveMemberRows.Count + $MoveRows.Count + $PermissionRows.Count
    if ($total -gt $script:MaxBatchRows) { throw "資料超過 $($script:MaxBatchRows) 列，請分批匯入。" }
    $ctx = New-PlanContext -Password $Password -DefaultOU $DefaultOU
    Add-GroupPlan $ctx $GroupRows
    Add-UserPlan $ctx $UserRows
    [object[]]$memberRows = [object[]]$ctx.MemberRows.ToArray() + [object[]]@($AddMemberRows)
    Add-MembershipPlan -Ctx $ctx -Rows $memberRows -Mode 'Add'
    Add-MembershipPlan -Ctx $ctx -Rows $RemoveMemberRows -Mode 'Remove'
    Add-MovePlan $ctx $MoveRows
    Add-PermissionPlan $ctx $PermissionRows
    Write-QueryLog -Action '建立變更預覽' -Target "共 $($ctx.Items.Count) 筆"
    return (Complete-Plan $ctx)
}

# ---------------------------------------------------------------------------
# 5. 資料夾權限（NTFS）—— 讀取、路徑保護與變更預覽；這一段只會讀取，不會修改權限
# ---------------------------------------------------------------------------
# 可以設定的權限；數值是 Windows 的 FileSystemRights（已含 Synchronize）
$script:FolderRights = [ordered]@{
    '讀取'     = 0x1200A9      # 讀取和執行（含列出資料夾內容），等同檔案總管「安全性」頁籤的「讀取和執行」
    '修改'     = 0x1301BF
    '完全控制' = 0x1F01FF
}
# 不允許變更的帳戶：動到這兩個，系統服務、備份或管理員可能無法再管理這個資料夾
$script:ProtectedSids = @{ 'S-1-5-18' = 'SYSTEM'; 'S-1-5-32-544' = 'Administrators' }
# 任何磁碟上都不允許修改的系統資料夾（包含底下的所有子資料夾）
$script:SystemFolders = @('Windows', 'Program Files', 'Program Files (x86)', 'ProgramData', 'System Volume Information', '$Recycle.Bin', 'Recovery', 'Boot', 'EFI', 'PerfLogs', 'NTDS', 'SYSVOL')
$script:PermissionActions = @('新增權限', '變更權限', '移除權限', '還原權限')

function ConvertTo-FolderRight {
    <#
        把 Excel 或表單填的權限轉成數值：讀取、修改、完全控制（也接受英文與「讀取和執行」）。
        無法辨識時回傳 0。
    #>
    param([string]$Text)
    switch -Regex ("$Text".Trim()) {
        '^(讀取|讀取和執行|唯讀|read|readandexecute|read & execute)$' { return [int]$script:FolderRights['讀取'] }
        '^(修改|讀寫|modify)$'                                        { return [int]$script:FolderRights['修改'] }
        '^(完全控制|full|fullcontrol|full control)$'                  { return [int]$script:FolderRights['完全控制'] }
    }
    return 0
}

function Expand-RightsMask {
    <#
        把通用權限（GENERIC_*，常見於系統建立的項目）換成對應的檔案權限，才能比較兩個權限的大小。
        回傳：Int64 數值
    #>
    param($Rights)
    [int64]$v = [int64]$Rights
    if ($v -lt 0) { $v += 4294967296 }
    [int64]$m = $v -band 0x1F01FF
    if ($v -band 0x10000000) { $m = $m -bor 0x1F01FF }
    if ($v -band 0x20000000) { $m = $m -bor 0x1200A0 }
    if ($v -band 0x40000000) { $m = $m -bor 0x120116 }
    if ($v -band [int64]2147483648) { $m = $m -bor 0x120089 }
    return $m
}

function Get-DriveUncRoot {
    <# 網路磁碟機代號 → 實際的 \\伺服器\共用 路徑；不是網路磁碟機時回傳空字串 #>
    param([string]$Letter)
    $d = Get-PSDrive -Name $Letter -PSProvider FileSystem -ErrorAction SilentlyContinue
    $root = "$($d.DisplayRoot)".Trim([char]0, ' ').TrimEnd('\')
    if ($root.StartsWith('\\')) { return $root }
    return ''
}

function Resolve-FolderPath {
    <#
    .SYNOPSIS
        檢查並整理資料夾路徑，擋下不該修改權限的位置（磁碟根目錄、系統資料夾、網域的 SYSVOL 等）。
        不會讀取資料夾內容。回傳 @{ Path = 整理後的路徑; Error = 不能使用的原因 }
    #>
    param([string]$Text)
    $p = "$Text".Trim().Trim('"').Trim("'").Trim() -replace '/', '\'
    if (-not $p) { return @{ Path = ''; Error = '沒有填資料夾' } }
    if ($p -match '^\\\\[?.]\\') { return @{ Path = $p; Error = '不支援 \\?\ 或 \\.\ 開頭的路徑' } }

    # 網路磁碟機（例如 Z:）換成實際的 \\伺服器\共用，才能正確檢查，還原清單在別台電腦上也能用
    if ($p -match '^([A-Za-z]):(\\.*)?$') {
        $rest = [string]$Matches[2]
        $root = Get-DriveUncRoot $Matches[1]
        if ($root) { $p = $root + $rest }
    }
    $isUnc = $p.StartsWith('\\')
    if (-not $isUnc -and $p -notmatch '^[A-Za-z]:\\') {
        return @{ Path = $p; Error = '請填完整路徑，例如 \\fileserver\share\財務部 或 D:\資料\財務部' }
    }
    $segs = @($p.Split('\') | Where-Object { $_ -ne '' })
    foreach ($s in $segs) {
        # Windows 會自動忽略名稱結尾的點和空白，「C:\Windows.」其實就是 C:\Windows，因此直接擋下
        if ($s -match '^\.+$' -or $s -match '[. ]$') { return @{ Path = $p; Error = "路徑中的「$s」不正確（不能使用 .、..，名稱結尾也不能是點或空白）" } }
        if ($s -match '[*?<>|"]' -or ($s.Contains(':') -and $s -notmatch '^[A-Za-z]:$')) { return @{ Path = $p; Error = "路徑中的「$s」含有不允許的字元" } }
    }

    # root：磁碟或共用本身；rest：root 底下的資料夾名稱
    if ($isUnc) {
        if ($segs.Count -lt 2) { return @{ Path = $p; Error = '請填到共用資料夾，例如 \\fileserver\share' } }
        $share = $segs[1]
        $rest = @($segs | Select-Object -Skip 2)
        $path = '\\' + ($segs -join '\')
        if ($share -match '^(sysvol|netlogon)$') { return @{ Path = $path; Error = '這是網域控制站的系統共用（SYSVOL / NETLOGON），不允許修改權限' } }
        if ($share -match '^(admin|ipc|print)\$$') { return @{ Path = $path; Error = "「$share」是系統管理共用，不允許修改權限" } }
        $isDrive = $share -match '^[A-Za-z]\$$'          # \\server\c$ 就是那台伺服器的 C 槽
    }
    else {
        $rest = @($segs | Select-Object -Skip 1)
        $path = $segs[0].ToUpperInvariant() + '\' + ($rest -join '\')
        $isDrive = $true
    }
    if ($isDrive) {
        if ($rest.Count -eq 0) { return @{ Path = $path; Error = '不允許修改磁碟根目錄的權限' } }
        if ($rest[0] -match '~\d') { return @{ Path = $path; Error = "請填資料夾的完整名稱，不要用縮寫「$($rest[0])」" } }
        if ($script:SystemFolders -contains $rest[0]) { return @{ Path = $path; Error = "「$($rest[0])」是系統資料夾，不允許修改權限" } }
        if ($rest.Count -eq 1 -and $rest[0] -ieq 'Users') { return @{ Path = $path; Error = '「Users」是所有使用者設定檔的上層資料夾，不允許修改權限' } }
    }
    return @{ Path = $path; Error = '' }
}

function New-AclRecord {
    <#
        一筆權限項目的簡單記錄（SID、允許 / 拒絕、權限數值、套用範圍），預覽、執行、還原都用同一種格式。
        參數 Inheritance / Propagation：Windows 的繼承旗標；3 / 0 = 此資料夾、子資料夾及檔案
    #>
    param([string]$Sid, [string]$Type = 'Allow', [int]$Rights, [int]$Inheritance = 3, [int]$Propagation = 0, [bool]$IsInherited = $false, [string]$Identity = '')
    [pscustomobject]@{ Sid = $Sid; Type = $Type; Rights = $Rights; Inheritance = $Inheritance; Propagation = $Propagation; IsInherited = $IsInherited; Identity = $Identity }
}

function Get-AclRecordKey {
    <# 一筆權限項目的比對用文字，例如 S-1-5-21-...|Allow|1179817|3|0 #>
    param($Record)
    return "$($Record.Sid)|$($Record.Type)|$($Record.Rights)|$($Record.Inheritance)|$($Record.Propagation)"
}

function ConvertTo-AclText {
    <#
        把資料夾「直接設定」的權限轉成一行文字，用來比對權限有沒有改變，也存進還原清單。
        例如「P0;S-1-5-21-...|Allow|1179817|3|0」；開頭 P1 表示已中斷繼承、P0 表示有繼承上層。
        繼承來的項目不列入：上層改變時它們會跟著變，不屬於這個資料夾自己的設定。
    #>
    param([object[]]$Rules, [bool]$Protected)
    $keys = @($Rules | Where-Object { $_ -and -not $_.IsInherited } | ForEach-Object { Get-AclRecordKey $_ } | Sort-Object -Unique)
    return ((@("P$([int]$Protected)") + $keys) -join ';')
}

function ConvertFrom-AclText {
    <#
        把 ConvertTo-AclText 產生的文字轉回權限項目。
        回傳 @{ Protected; Rules }；格式不正確時丟出錯誤（避免用損壞的還原清單去改權限）
    #>
    param([string]$Text)
    $parts = @("$Text".Trim() -split ';')
    if ($parts[0] -notmatch '^P([01])$') { throw '權限備份的格式不正確' }
    $protected = $Matches[1] -eq '1'
    $rules = foreach ($t in @($parts | Select-Object -Skip 1)) {
        if ($t -notmatch '^(S-1-[0-9-]+)\|(Allow|Deny)\|(-?\d+)\|([0-3])\|([0-3])$') { throw "權限備份的格式不正確：$t" }
        New-AclRecord -Sid $Matches[1] -Type $Matches[2] -Rights ([int]$Matches[3]) -Inheritance ([int]$Matches[4]) -Propagation ([int]$Matches[5])
    }
    return @{ Protected = $protected; Rules = @($rules | Where-Object { $_ }) }
}

function Get-FolderSecurity {
    <#
        讀取資料夾的權限（只讀取存取清單，不含擁有者與稽核），回傳 Windows 的 DirectorySecurity 物件。
        Windows PowerShell 5.1 與 PowerShell 7 的呼叫方式不同，在這裡統一處理。
    #>
    param([Parameter(Mandatory)][string]$Path)
    $dir = New-Object System.IO.DirectoryInfo($Path)
    $section = [System.Security.AccessControl.AccessControlSections]::Access
    if ($PSVersionTable.PSVersion.Major -ge 6) { return [System.IO.FileSystemAclExtensions]::GetAccessControl($dir, $section) }
    return $dir.GetAccessControl($section)
}

function ConvertTo-SidObject {
    <# SID 文字 → Windows 的 SecurityIdentifier 物件 #>
    param([string]$Sid)
    return (New-Object System.Security.Principal.SecurityIdentifier($Sid))
}

function Get-SidAccountName {
    <# SID → 帳戶名稱（例如 CORP\Finance-RO）；帳戶已刪除或查不到時回傳空字串 #>
    param([string]$Sid)
    try { return [string](ConvertTo-SidObject $Sid).Translate([System.Security.Principal.NTAccount]).Value } catch { return '' }
}

function Read-SecurityRule {
    <#
        把 DirectorySecurity 物件中的權限項目轉成簡單記錄（New-AclRecord），不查詢帳戶名稱。
    #>
    param($Security)
    foreach ($r in @($Security.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier]))) {
        if (-not $r) { continue }
        New-AclRecord -Sid ([string]$r.IdentityReference) -Type ([string]$r.AccessControlType) -Rights ([int]$r.FileSystemRights) `
            -Inheritance ([int]$r.InheritanceFlags) -Propagation ([int]$r.PropagationFlags) -IsInherited ([bool]$r.IsInherited)
    }
}

function Get-FolderAclState {
    <#
        讀取資料夾目前的權限狀態，給預覽使用。
        回傳 @{ Rules（含帳戶名稱）; Protected（是否中斷繼承）; Text（直接設定的權限，比對用）; Sddl（完整備份）; Error }
    #>
    param([Parameter(Mandatory)][string]$Path)
    if (-not (Test-Path -LiteralPath $Path)) { return @{ Error = '找不到資料夾，或沒有讀取權限' } }
    if (-not (Test-Path -LiteralPath $Path -PathType Container)) { return @{ Error = '這是檔案，只能修改資料夾的權限' } }
    if ($Path -match '^[A-Za-z]:' -and ([int][System.IO.File]::GetAttributes($Path) -band [int][System.IO.FileAttributes]::ReparsePoint)) {
        return @{ Error = '這是連結（捷徑資料夾），請改填它實際指向的資料夾' }
    }
    try {
        $sec = Get-FolderSecurity -Path $Path
        if (-not $sec.AreAccessRulesCanonical) { return @{ Error = '這個資料夾的權限排列順序不正常，請先在檔案總管的「安全性 > 進階」開啟並讓 Windows 重新排序' } }
        $rules = @(Read-SecurityRule $sec)
        if ($rules.Count -eq 0) { return @{ Error = '這個資料夾沒有任何權限項目，請先在檔案總管確認' } }
        $names = @{}
        foreach ($r in $rules) {
            if (-not $names.ContainsKey($r.Sid)) { $names[$r.Sid] = Get-SidAccountName $r.Sid }
            $r.Identity = $names[$r.Sid]
        }
        $protected = [bool]$sec.AreAccessRulesProtected
        return @{
            Rules = $rules; Protected = $protected; Text = (ConvertTo-AclText -Rules $rules -Protected $protected)
            Sddl = [string]$sec.GetSecurityDescriptorSddlForm([System.Security.AccessControl.AccessControlSections]::Access); Error = ''
        }
    }
    catch { return @{ Error = "讀取權限失敗：$(Get-AclErrorText $_.Exception)" } }
}

function Get-FolderItemCount {
    <#
        概略計算資料夾底下有多少檔案與子資料夾（只讀取），用來提醒套用權限可能要花多久。
        最多數到 Limit 個或 Seconds 秒就停止。回傳 @{ Count; More（還有更多沒數完） }
    #>
    param([string]$Path, [int]$Limit = 5000, [int]$Seconds = 3)
    $count = 0
    $until = (Get-Date).AddSeconds($Seconds)
    $queue = New-Object System.Collections.Generic.Queue[string]
    $queue.Enqueue($Path)
    while ($queue.Count -gt 0) {
        $dir = $queue.Dequeue()
        try {
            foreach ($d in [System.IO.Directory]::EnumerateDirectories($dir)) {
                $count++
                if ($count -ge $Limit -or (Get-Date) -gt $until) { return @{ Count = $count; More = $true } }
                if (-not ([int][System.IO.File]::GetAttributes($d) -band [int][System.IO.FileAttributes]::ReparsePoint)) { $queue.Enqueue($d) }
            }
            foreach ($f in [System.IO.Directory]::EnumerateFiles($dir)) {
                $count++
                if ($count -ge $Limit -or (Get-Date) -gt $until) { return @{ Count = $count; More = $true } }
            }
        }
        catch { Write-Verbose "無法讀取 $dir：$($_.Exception.Message)" }
    }
    return @{ Count = $count; More = $false }
}

function Get-OperatorSidSet {
    <# 目前登入者自己與所屬群組的 SID（用來提醒「你自己也是靠這個帳戶取得權限」）；非 Windows 時是空集合 #>
    $set = New-Object 'System.Collections.Generic.HashSet[string]'
    try {
        $id = [System.Security.Principal.WindowsIdentity]::GetCurrent()
        [void]$set.Add([string]$id.User)
        foreach ($g in $id.Groups) { [void]$set.Add([string]$g) }
    }
    catch { Write-Verbose '無法取得目前登入者的群組' }
    return , $set
}

function Get-AccountLabel {
    <#
        權限清單上顯示的帳戶文字，例如 Finance-RO（群組）、SYSTEM（內建帳戶）、S-1-5-21-...（已刪除的帳戶）。
        參數 Sid：帳戶的 SID；Identity：Windows 查到的帳戶名稱（可空白）
    #>
    param([string]$Sid, [string]$Identity = '')
    $id = Resolve-AclIdentity -Identity $(if ($Identity) { $Identity } else { $Sid }) -Sid $Sid
    if ($id.SamAccountName) { return "$($id.SamAccountName)（$($id.Category)）" }
    if ($id.Category -eq '孤立 SID') { return "$Sid（已刪除的帳戶）" }
    if ($Identity) { return $Identity }
    if ($id.DisplayName) { return [string]$id.DisplayName }
    return $Sid
}

function ConvertTo-RightsText {
    <#
        把幾筆權限項目寫成一句話，例如「修改」「讀取和執行（只有此資料夾）」；
        套用範圍是預設值（此資料夾、子資料夾及檔案）時不另外註明，加 -ShowScope 才會寫出來。
    #>
    param([object[]]$Rules, [switch]$ShowScope)
    $parts = foreach ($r in $Rules) {
        $t = Convert-FileSystemRight -Rights $r.Rights
        if ($r.Type -eq 'Deny') { $t = "拒絕 $t" }
        if ($ShowScope -or $r.Inheritance -ne 3 -or $r.Propagation -ne 0) { $t += "（$(Convert-InheritanceToText -InheritanceFlags $r.Inheritance -PropagationFlags $r.Propagation)）" }
        $t
    }
    return (@($parts) -join ' + ')
}

function Find-PermissionAccount {
    <#
        找出要設定或移除權限的帳戶。
        可填：帳號、群組名稱、電腦名稱、CORP\帳號，或權限清單上的 SID（清除已刪除帳戶留下的項目用）。
        移除時會先比對資料夾權限清單上的名稱，避免把「FS01\jdoe」（伺服器本機帳戶）誤認成 AD 的 jdoe。
        回傳 @{ Sid; Label; Sam; IsNew; Class; Error }
    #>
    param($Ctx, [string]$Text, [object[]]$Rules, [switch]$ForRemove)
    $t = "$Text".Trim()
    $none = @{ Sid = ''; Label = $t; Sam = ''; IsNew = $false; Class = ''; Error = '' }
    if (-not $t) { $none.Error = '沒有填帳戶'; return $none }

    if ($ForRemove) {
        $hit = @($Rules | Where-Object { $_.Sid -ieq $t -or ($_.Identity -and $_.Identity -ieq $t) } | Select-Object -First 1)
        if ($hit.Count -gt 0) { return @{ Sid = $hit[0].Sid; Label = (Get-AccountLabel -Sid $hit[0].Sid -Identity $hit[0].Identity); Sam = ''; IsNew = $false; Class = ''; Error = '' } }
    }
    if ($t -match '^S-1-[0-9-]+$') {
        $none.Error = if ($ForRemove) { '這個資料夾的權限清單中沒有這個 SID' } else { '新增或變更權限時請填帳號或群組名稱，不要填 SID' }
        return $none
    }
    if ($t -match '^([^\\]+)\\') {
        $prefix = $Matches[1]
        $dom = Get-DomainInfo $Ctx
        if (-not $dom.NetBIOS) { $none.Error = "無法確認「$prefix」是不是目前的網域，請只填帳號或群組名稱"; return $none }
        if ($prefix -ine $dom.NetBIOS -and $prefix -ine $dom.DNS) { $none.Error = "「$prefix」不是目前的網域，只能設定網域 $($dom.NetBIOS) 的帳戶"; return $none }
    }
    $o = Find-ADPrincipal $Ctx $t
    if (-not $o) { $none.Error = "找不到帳戶：$t"; return $none }
    $classText = @{ user = '使用者'; inetOrgPerson = '使用者'; group = '群組'; computer = '電腦' }
    if (-not $classText.ContainsKey($o.Class)) { $none.Error = "不支援這種帳戶（$($o.Class)）"; return $none }
    $res = @{ Sid = [string]$o.Sid; Label = "$($o.Sam)（$($classText[$o.Class])）"; Sam = $o.Sam; IsNew = (-not $o.Exists); Class = $o.Class; Error = '' }
    if ($o.Class -eq 'group' -and $o.IsDistribution) { $res.Error = "「$($o.Sam)」是發佈群組，不能用來設定權限（需要安全性群組）" }
    elseif ($o.Exists -and -not $res.Sid) { $res.Error = "讀不到「$($o.Sam)」的 SID" }
    elseif (-not $ForRemove -and $res.Sid -like 'S-1-5-32-*' -and -not $script:ProtectedSids.ContainsKey($res.Sid)) {
        $res.Error = "「$($o.Sam)」是內建群組，在每台伺服器上代表不同的本機群組，請改用自己建立的群組"
    }
    return $res
}

function Get-PermissionWarning {
    <#
        預覽時要特別提醒的事：繼承的權限仍有效、另有拒絕項目、影響全網域的群組、管理員群組、自己的權限。
        參數 NewRights：變更後的權限數值；移除時是 0
        回傳：提醒文字的陣列
    #>
    param($Ctx, [string]$Sid, [object[]]$Rules, [int64]$NewRights)
    $mine = @($Rules | Where-Object { $_.Sid -eq $Sid })
    $inherited = @($mine | Where-Object { $_.IsInherited -and $_.Type -eq 'Allow' })
    $extra = @($inherited | Where-Object { ((Expand-RightsMask $_.Rights) -band (-bnot $NewRights) -band 0x0F01FF) -ne 0 })
    if ($extra.Count -gt 0) { "從上層繼承的「$(ConvertTo-RightsText $extra)」仍然有效，要降低請到上層資料夾修改" }
    $deny = @($mine | Where-Object { $_.Type -eq 'Deny' })
    if ($deny.Count -gt 0) { "這個帳戶另有「$(ConvertTo-RightsText $deny)」項目，不會變動；拒絕優先於允許" }
    if ($NewRights -ne 0 -and $Sid -match '^S-1-5-21-.*-(513|514|515)$') { '這是涵蓋全網域帳戶的群組，會讓所有人都取得權限' }
    if ($Sid -match '^S-1-5-21-.*-(512|519)$') { '這是網域管理員群組，變更後管理員可能無法管理這個資料夾' }
    if ($null -eq $Ctx.OperatorSids) { $Ctx.OperatorSids = Get-OperatorSidSet }
    if ($Ctx.OperatorSids.Contains($Sid) -and $NewRights -ne $script:FolderRights['完全控制']) { '你自己也是透過這個帳戶取得權限，變更後可能無法再管理這個資料夾' }
}

function Get-FolderInfo {
    <#
        整理路徑並讀取權限；同一次預覽中，同一個資料夾只讀取一次。
        回傳 @{ Path; Error; State（Get-FolderAclState 的結果）; Count（底下的項目數） }
    #>
    param($Ctx, [string]$Text)
    $r = Resolve-FolderPath $Text
    if ($r.Error) { return @{ Path = $(if ($r.Path) { $r.Path } else { $Text }); Error = $r.Error; State = $null; Count = $null } }
    $key = $r.Path.ToLowerInvariant()
    if (-not $Ctx.Folder.ContainsKey($key)) {
        $state = Get-FolderAclState -Path $r.Path
        $count = $null
        if (-not $state.Error -and $Ctx.CountSeconds -lt 20) {
            $t = Get-Date
            $count = Get-FolderItemCount -Path $r.Path
            $Ctx.CountSeconds += ((Get-Date) - $t).TotalSeconds
        }
        $Ctx.Folder[$key] = @{ Path = $r.Path; Error = $state.Error; State = $state; Count = $count }
    }
    return $Ctx.Folder[$key]
}

function Add-PermissionPlan {
    <#
        預覽「資料夾權限」：逐列檢查資料夾、帳戶、動作與權限，並和資料夾目前的權限比對，
        決定是新增權限、變更權限（例如 讀取 → 修改）或移除權限。只讀取，不會修改。
        只處理「直接設定」在這個資料夾上的允許項目；繼承來的與拒絕的項目都不會動。
        參數 Rows：Folder（資料夾）、Account（帳戶，可用 ; 分隔多個）、Action（動作）、Rights（權限）
    #>
    param($Ctx, [object[]]$Rows)
    $seen = @{}
    foreach ($r in $Rows) {
        # (1) 動作與權限：沒填動作表示設定（新增或變更）
        $rowErrors = New-Object System.Collections.Generic.List[string]
        $remove = $false
        switch -Regex ("$($r.Action)".Trim()) {
            '^(|新增|變更|修改|設定|加入|add|set|change)$' { break }
            '^(移除|刪除|remove|delete)$' { $remove = $true; break }
            default { $rowErrors.Add("動作「$($r.Action)」無法辨識（新增 / 變更 / 移除）") }
        }
        $rights = ConvertTo-FolderRight $r.Rights
        if (-not $remove -and $rights -eq 0) {
            if ("$($r.Rights)".Trim()) { $rowErrors.Add("權限「$($r.Rights)」無法辨識（讀取 / 修改 / 完全控制）") } else { $rowErrors.Add('沒有填權限（讀取 / 修改 / 完全控制）') }
        }

        # (2) 資料夾：整理路徑、擋下系統資料夾，並讀取目前的權限
        $folder = Get-FolderInfo $Ctx $r.Folder
        if ($folder.Error) { $rowErrors.Add($folder.Error) }
        $rules = @(if (-not $folder.Error) { $folder.State.Rules })

        $accounts = @(Split-NameList $r.Account)
        if ($accounts.Count -eq 0) { $accounts = @('') }
        foreach ($acctText in $accounts) {
            $errors = New-Object System.Collections.Generic.List[string]
            $errors.AddRange($rowErrors)
            $skip = ''; $notes = @()
            $action = if ($remove) { '移除權限' } else { '新增權限' }
            # (3) 帳戶：資料夾讀不到時仍檢查帳戶，讓使用者一次看到所有問題
            $acct = Find-PermissionAccount -Ctx $Ctx -Text $acctText -Rules $rules -ForRemove:$remove
            if ($acct.Error) { $errors.Add($acct.Error) }
            if ($acct.Sid -and $script:ProtectedSids.ContainsKey($acct.Sid)) { $errors.Add("不允許變更 $($script:ProtectedSids[$acct.Sid]) 的權限（避免系統或管理員無法管理這個資料夾）") }

            # (4) 同一個資料夾的同一個帳戶只能出現一次，避免結果取決於先後順序
            $key = "$($folder.Path)|$(if ($acct.Sid) { $acct.Sid } else { $acct.Label })".ToLowerInvariant()
            if (-not $acct.Error) {
                if ($seen.ContainsKey($key)) { $errors.Add("與 $($seen[$key]) 重複（同一個資料夾與帳戶）") } else { $seen[$key] = $r.Source }
            }

            # (5) 和目前的權限比對
            $old = @(); $new = @()
            if ($errors.Count -eq 0) {
                $mine = @($rules | Where-Object { $acct.Sid -and $_.Sid -eq $acct.Sid -and $_.Type -eq 'Allow' })
                $old = @($mine | Where-Object { -not $_.IsInherited })
                $inherited = @($mine | Where-Object { $_.IsInherited })
                if ($remove) {
                    if ($acct.IsNew) { $errors.Add('這是這次新增的帳戶，還沒有任何權限') }
                    elseif ($old.Count -eq 0 -and $inherited.Count -gt 0) { $errors.Add("「$(ConvertTo-RightsText $inherited)」是從上層資料夾繼承的，要移除請到上層資料夾修改") }
                    elseif ($old.Count -eq 0) { $skip = '這個帳戶在此資料夾上沒有允許的權限' }
                    elseif (@($rules | Where-Object { $_.Type -eq 'Allow' -and $_.Sid -ne $acct.Sid }).Count -eq 0) { $errors.Add('這是資料夾上唯一的權限，移除後所有人都不能使用') }
                    elseif ("$($r.Rights)".Trim()) { $notes += '移除時不看「權限」欄，會移除這個帳戶在此資料夾上的全部允許權限' }
                }
                else {
                    $new = @(New-AclRecord -Sid $acct.Sid -Rights $rights)
                    $covered = @($inherited | Where-Object { ((-bnot (Expand-RightsMask $_.Rights)) -band $rights -band 0x0F01FF) -eq 0 -and $_.Inheritance -eq 3 -and -not ($_.Propagation -band 2) })
                    if ($old.Count -eq 1 -and (Get-AclRecordKey $old[0]) -eq (Get-AclRecordKey $new[0])) { $skip = "已經有「$(ConvertTo-RightsText $old)」權限" }
                    elseif ($old.Count -eq 0 -and $covered.Count -gt 0) { $skip = "已經從上層繼承「$(ConvertTo-RightsText $covered)」，不需要另外設定（要降低權限請到上層資料夾修改）" }
                    elseif ($old.Count -gt 0) { $action = '變更權限' }
                    if ($acct.IsNew) { $notes += '這次新增的帳戶，建立後再設定權限' }
                }
                if ($errors.Count -eq 0 -and -not $skip -and $acct.Sid) {
                    $notes += @(Get-PermissionWarning -Ctx $Ctx -Sid $acct.Sid -Rules $rules -NewRights $(if ($remove) { 0 } else { $rights }))
                }
            }

            # (6) 建立預覽項目（Remove / Add 是執行時要拿掉、要加上的權限項目）
            $oldText = ConvertTo-RightsText $old
            $newText = if ($remove) { '' } elseif ($new.Count) { ConvertTo-RightsText $new -ShowScope:(@($old | Where-Object { $_.Inheritance -ne 3 -or $_.Propagation -ne 0 }).Count -gt 0) } else { "$($r.Rights)".Trim() }
            $change = if ($action -eq '變更權限') { "$oldText → $newText" } elseif ($remove) { $oldText } else { $newText }
            $detail = "帳戶：$($acct.Label)" + $(if ($change) { "；權限：$change" } else { '' })
            $Ctx.Items.Add((New-PlanItem -Source $r.Source -Action $action -Target $folder.Path -Detail $detail -Errors $errors.ToArray() -Skip $skip -Note ($notes -join '；') -Data @{
                        Path = $folder.Path; AccountSid = $acct.Sid; AccountSam = $acct.Sam; Remove = $old; Add = $new
                        ExpectedText = $(if ($folder.State) { $folder.State.Text } else { '' })
                        # 以下只給預覽畫面顯示用
                        AccountLabel = $acct.Label; ChangeText = $change; Notes = $notes; FolderCount = $folder.Count
                    }))
        }
    }
}

function Add-RestorePermissionPlan {
    <#
        預覽「還原權限」：比對資料夾目前的權限與還原清單（或權限備份）中記錄的原本權限，
        列出要拿掉與要加回的項目。只處理直接設定的項目，不會改變繼承設定。
        參數 Rows：Source、Folder、Before（原本的權限）、After（那次執行後的權限，可空白）
    #>
    param($Ctx, [object[]]$Rows)
    $seen = @{}
    foreach ($r in $Rows) {
        $errors = New-Object System.Collections.Generic.List[string]
        $skip = ''; $notes = @(); $remove = @(); $add = @()
        $folder = Get-FolderInfo $Ctx $r.Folder
        if ($folder.Error) { $errors.Add($folder.Error) }
        $before = $null
        try { $before = ConvertFrom-AclText $r.Before } catch { $errors.Add($_.Exception.Message) }
        $key = "$($folder.Path)".ToLowerInvariant()
        if ($seen.ContainsKey($key)) { $errors.Add("與 $($seen[$key]) 重複（同一個資料夾）") } else { $seen[$key] = $r.Source }

        if ($errors.Count -eq 0) {
            $state = $folder.State
            if ($state.Protected -ne $before.Protected) { $errors.Add('這個資料夾的「中斷繼承」設定在那之後被改過，無法自動還原，請在檔案總管手動處理') }
            else {
                $want = @($before.Rules | ForEach-Object { Get-AclRecordKey $_ })
                $current = @($state.Rules | Where-Object { -not $_.IsInherited })
                $have = @($current | ForEach-Object { Get-AclRecordKey $_ })
                $remove = @($current | Where-Object { $want -notcontains (Get-AclRecordKey $_) })
                $add = @($before.Rules | Where-Object { $have -notcontains (Get-AclRecordKey $_) })
                if (@($remove | Where-Object { $script:ProtectedSids.ContainsKey($_.Sid) }).Count -gt 0) { $errors.Add('還原會移除 SYSTEM 或 Administrators 目前的權限，請在檔案總管手動處理') }
                elseif ($remove.Count + $add.Count -eq 0) { $skip = '目前的權限已經和原本相同' }
                elseif ("$($r.After)".Trim() -and $state.Text -ne "$($r.After)".Trim()) { $notes += '那次執行之後，這個資料夾的權限又被改過；還原會連同後來的變更一起蓋掉' }
            }
        }
        $label = { param($x) $n = @(@($folder.State.Rules) | Where-Object { $_ -and $_.Sid -eq $x.Sid } | Select-Object -First 1); Get-AccountLabel -Sid $x.Sid -Identity $(if ($n.Count) { $n[0].Identity } else { '' }) }
        # 畫面上依帳戶合併：同時有拿掉與加回的顯示「目前 → 還原後」
        $lines = @(foreach ($sid in @(@($remove) + @($add) | ForEach-Object { $_.Sid } | Select-Object -Unique)) {
                $from = @($remove | Where-Object { $_.Sid -eq $sid }); $to = @($add | Where-Object { $_.Sid -eq $sid })
                $name = & $label @($from + $to)[0]
                if ($from.Count -and $to.Count) {
                    $scope = @($from + $to | Where-Object { $_.Inheritance -ne 3 -or $_.Propagation -ne 0 }).Count -gt 0
                    [pscustomobject]@{ Sign = '→'; Text = "${name}：$(ConvertTo-RightsText $from -ShowScope:$scope) → $(ConvertTo-RightsText $to -ShowScope:$scope)" }
                }
                elseif ($to.Count) { [pscustomobject]@{ Sign = '+'; Text = "${name}：$(ConvertTo-RightsText $to)" } }
                else { [pscustomobject]@{ Sign = '-'; Text = "${name}：$(ConvertTo-RightsText $from)" } }
            })
        $detail = @($lines | ForEach-Object { "$($_.Sign) $($_.Text)" }) -join '；'
        $Ctx.Items.Add((New-PlanItem -Source $r.Source -Action '還原權限' -Target $folder.Path -Detail $detail -Errors $errors.ToArray() -Skip $skip -Note ($notes -join '；') -Data @{
                    Path = $folder.Path; AccountSid = ''; AccountSam = ''; Remove = $remove; Add = $add
                    ExpectedText = $(if ($folder.State) { $folder.State.Text } else { '' })
                    AccountLabel = ''; ChangeText = ''; Lines = $lines; Notes = $notes; FolderCount = $folder.Count
                }))
    }
}

# ---------------------------------------------------------------------------
# 6. 還原清單
# ---------------------------------------------------------------------------
function New-UndoPlan {
    <#
    .SYNOPSIS
        讀取執行後產生的還原清單或權限備份（CSV），建立「復原」的變更計畫（一樣先預覽）。
        刪除只會針對清單中記錄的 ObjectGUID，不會刪到後來建立的同名物件。
    #>
    [CmdletBinding()]
    param([Parameter(Mandatory)][string]$Path)
    $rows = @((Import-Spreadsheet -Path $Path)['CSV'])
    $ctx = New-PlanContext
    $srv = Get-ADServerParam
    $addRows = New-Object System.Collections.Generic.List[object]
    $removeRows = New-Object System.Collections.Generic.List[object]
    $moveRows = New-Object System.Collections.Generic.List[object]
    $permRows = New-Object System.Collections.Generic.List[object]
    foreach ($r in $rows) {
        $src = "還原清單!$($r.__Row)"
        $act = "$($r.'動作')"
        switch ($act) {
            { $_ -in '刪除使用者', '刪除群組' } {
                $errors = @(); $skip = ''; $note = ''
                $guid = "$($r.ObjectGUID)".Trim()
                $expect = if ($act -eq '刪除使用者') { 'user' } else { 'group' }
                $o = $null
                if (-not $guid) { $errors += '還原清單沒有 ObjectGUID，無法安全刪除' }
                else {
                    try { $o = Get-ADObject -Identity $guid -Properties sAMAccountName, objectClass, member @srv -ErrorAction Stop } catch { $o = $null }
                    if (-not $o) { $skip = '物件已不存在' }
                    elseif ([string](@($o.objectClass)[-1]) -ne $expect) { $errors += '物件類型與還原清單不符' }
                    elseif ($expect -eq 'group' -and @($o.member).Count -gt 0) { $note = "注意：群組目前有 $(@($o.member).Count) 個成員，刪除後這些成員關係會一起消失" }
                    elseif ($expect -eq 'user') { $note = '注意：刪除使用者無法復原（除非網域有啟用資源回收筒）' }
                }
                $ctx.Items.Add((New-PlanItem -Source $src -Action $act -Target "$($r.'對象')" -Detail "ObjectGUID：$guid" -Errors $errors -Skip $skip -Note $note -Data @{ Identity = $guid }))
            }
            '移除成員' { $removeRows.Add([pscustomobject]@{ Source = $src; Group = $r.'群組'; Member = $r.'成員' }) }
            '加入成員' { $addRows.Add([pscustomobject]@{ Source = $src; Group = $r.'群組'; Member = $r.'成員' }) }
            '搬移物件' {
                $obj = if ("$($r.ObjectGUID)".Trim()) { "$($r.ObjectGUID)".Trim() } else { "$($r.'對象')" }
                $moveRows.Add([pscustomobject]@{ Source = $src; Object = $obj; SourceOU = ''; TargetOU = $r.'目標 OU' })
            }
            '還原權限' { $permRows.Add([pscustomobject]@{ Source = $src; Folder = $r.'對象'; Before = $r.'原本的權限'; After = $r.'變更後的權限' }) }
            default { $ctx.Items.Add((New-PlanItem -Source $src -Action "$act" -Target "$($r.'對象')" -Detail '' -Errors @("無法辨識的動作「$act」"))) }
        }
    }
    Add-MembershipPlan -Ctx $ctx -Rows $addRows.ToArray() -Mode 'Add'
    Add-MovePlan $ctx $moveRows.ToArray()
    Add-MembershipPlan -Ctx $ctx -Rows $removeRows.ToArray() -Mode 'Remove'
    Add-RestorePermissionPlan $ctx $permRows.ToArray()
    Write-QueryLog -Action '建立還原預覽' -Target $Path
    return (Complete-Plan $ctx)
}

function New-UndoEntry {
    <#
        還原清單（與權限備份）的一列；兩種檔案的欄位相同，都可以用管理選單 [8] 載入。
        參數 Values：要填入的欄位，沒有填的欄位是空白
    #>
    param([hashtable]$Values)
    $e = [ordered]@{ '動作' = ''; '群組' = ''; '成員' = ''; '對象' = ''; 'ObjectGUID' = ''; '目標 OU' = ''; '原始動作' = ''
        '執行時間' = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'); '原本的權限' = ''; '變更後的權限' = ''; 'SDDL 備份' = '' }
    foreach ($k in $Values.Keys) { $e[$k] = $Values[$k] }
    return [pscustomobject]$e
}

function Save-UndoFile {
    <# 把還原清單 / 權限備份寫成 CSV（UTF-8 含 BOM，Excel 可直接開），回傳檔案路徑 #>
    param([object[]]$Entries, [string]$Folder, [string]$Name)
    if (-not (Test-Path -LiteralPath $Folder)) { New-Item -ItemType Directory -Path $Folder -Force | Out-Null }
    $base = Join-Path $Folder ("{0}_{1}" -f $Name, (Get-Date -Format 'yyyyMMdd_HHmmss'))
    $file = "$base.csv"
    # 同一秒內執行兩次時加上序號，絕對不覆蓋先前的備份
    for ($i = 2; Test-Path -LiteralPath $file; $i++) { $file = "${base}_$i.csv" }
    $enc = if ($PSVersionTable.PSVersion.Major -ge 6) { 'utf8BOM' } else { 'UTF8' }
    $Entries | Export-Csv -LiteralPath $file -NoTypeInformation -Encoding $enc -ErrorAction Stop
    return $file
}

function Save-PermissionBackup {
    <#
        修改權限「之前」，先把每個資料夾目前的完整權限存成備份檔（權限備份_日期時間.csv）。
        就算執行到一半當機，也能用管理選單 [8] 載入這個檔案還原。
        存檔失敗時丟出錯誤，呼叫端就不會修改任何資料夾權限。
    #>
    param([object[]]$Items, [string]$Folder)
    $seen = @{}
    $entries = foreach ($it in $Items) {
        $key = ([string]$it.Data.Path).ToLowerInvariant()
        if ($seen.ContainsKey($key)) { continue }
        $seen[$key] = $true
        $sec = $null
        try { $sec = Get-FolderSecurity -Path $it.Data.Path } catch { continue }     # 讀不到的資料夾，執行時會回報失敗，也不會寫入
        New-UndoEntry @{ '動作' = '還原權限'; '對象' = $it.Data.Path; '原始動作' = '修改權限前的備份'
            '原本的權限' = (ConvertTo-AclText -Rules @(Read-SecurityRule $sec) -Protected ([bool]$sec.AreAccessRulesProtected))
            'SDDL 備份' = [string]$sec.GetSecurityDescriptorSddlForm([System.Security.AccessControl.AccessControlSections]::Access) }
    }
    if (@($entries).Count -eq 0) { return $null }
    return (Save-UndoFile -Entries @($entries) -Folder $Folder -Name '權限備份')
}

function Save-UndoList {
    <#
        執行後產生還原清單 CSV：依「最後做的最先還原」的順序，記錄每一筆變更的反向動作：
        新增群組 → 刪除群組、新增使用者 → 刪除使用者（以 ObjectGUID 識別）、
        加入成員 → 移除成員、移除成員 → 加入成員、搬移物件 → 搬回原本的 OU、
        修改資料夾權限 → 還原權限（每個資料夾一列，記錄執行前的權限）。
        參數 Done：已成功（或已部分建立）的 AD 變更；Permissions：Invoke-FolderPermissionChange 的回傳值；Folder：存放資料夾
        回傳：還原清單的路徑；沒有任何可還原的變更時回傳 $null
    #>
    param([object[]]$Done = @(), [object[]]$Permissions = @(), [string]$Folder)
    $entries = New-Object System.Collections.Generic.List[object]
    # 反向順序：最後做的最先復原（資料夾權限是最後執行的）
    for ($i = $Permissions.Count - 1; $i -ge 0; $i--) {
        $x = $Permissions[$i]
        $entries.Add((New-UndoEntry @{ '動作' = '還原權限'; '對象' = $x.Path; '原始動作' = '修改資料夾權限'; '原本的權限' = $x.Before; '變更後的權限' = $x.After; 'SDDL 備份' = $x.Sddl }))
    }
    for ($i = $Done.Count - 1; $i -ge 0; $i--) {
        $it = $Done[$i]
        $e = @{ '原始動作' = $it.Action }
        switch ($it.Action) {
            '新增群組'   { $e['動作'] = '刪除群組'; $e['對象'] = $it.Data.SamAccountName; $e['ObjectGUID'] = $it.CreatedGuid }
            '新增使用者' { $e['動作'] = '刪除使用者'; $e['對象'] = $it.Data.SamAccountName; $e['ObjectGUID'] = $it.CreatedGuid }
            '加入成員'   { $e['動作'] = '移除成員'; $e['群組'] = $it.Data.GroupSam; $e['成員'] = $it.Data.MemberSam; $e['對象'] = $it.Data.GroupSam }
            '移除成員'   { $e['動作'] = '加入成員'; $e['群組'] = $it.Data.GroupSam; $e['成員'] = $it.Data.MemberSam; $e['對象'] = $it.Data.GroupSam }
            '搬移物件'   { $e['動作'] = '搬移物件'; $e['對象'] = $it.Data.Name; $e['ObjectGUID'] = $it.Data.Identity; $e['目標 OU'] = $it.Data.SourcePath }
        }
        if ($e['動作']) { $entries.Add((New-UndoEntry $e)) }      # 刪除使用者 / 群組無法還原，不列入
    }
    if ($entries.Count -eq 0) { return $null }
    return (Save-UndoFile -Entries $entries.ToArray() -Folder $Folder -Name '還原清單')
}

# ---------------------------------------------------------------------------
# 7. 執行 —— ★ 只有這一段會修改 AD 與資料夾權限
# ---------------------------------------------------------------------------
function Invoke-ADChangeItem {
    <# ★ 整個工具中唯一會修改 AD 的函式；資料夾權限由 Save-FolderSecurity 寫入（tests\ManagementSafety.Tests.ps1 會檢查） #>
    param([Parameter(Mandatory)]$Item, [securestring]$Password)
    $srv = Get-ADServerParam
    $d = $Item.Data
    switch ($Item.Action) {
        '新增群組' {
            $p = @{ Name = $d.Name; SamAccountName = $d.SamAccountName; Path = $d.Path; GroupScope = $d.GroupScope; GroupCategory = $d.GroupCategory; PassThru = $true; ErrorAction = 'Stop' }
            if ($d.DisplayName) { $p['DisplayName'] = $d.DisplayName }
            if ($d.Description) { $p['Description'] = $d.Description }
            if ($d.Info) { $p['OtherAttributes'] = @{ info = $d.Info } }
            return (New-ADGroup @p @srv)
        }
        '新增使用者' {
            $p = @{ Name = $d.Name; SamAccountName = $d.SamAccountName; Path = $d.Path; AccountPassword = $Password; ChangePasswordAtLogon = $true
                Enabled = [bool]$d.Enabled; PassThru = $true; ErrorAction = 'Stop' }
            foreach ($f in 'UserPrincipalName', 'GivenName', 'Surname', 'DisplayName', 'EmailAddress', 'Department', 'Title', 'Company', 'Office', 'OfficePhone', 'MobilePhone', 'EmployeeID', 'Manager', 'Description') {
                if ($d[$f]) { $p[$f] = $d[$f] }
            }
            if ($d.AccountExpirationDate) { $p['AccountExpirationDate'] = $d.AccountExpirationDate }
            if ($d.Info) { $p['OtherAttributes'] = @{ info = $d.Info } }
            return (New-ADUser @p @srv)
        }
        '加入成員' { Add-ADGroupMember -Identity $d.Group -Members $d.Member -ErrorAction Stop @srv; return $null }
        '移除成員' { Remove-ADGroupMember -Identity $d.Group -Members $d.Member -Confirm:$false -ErrorAction Stop @srv; return $null }
        '搬移物件' { Move-ADObject -Identity $d.Identity -TargetPath $d.TargetPath -Confirm:$false -ErrorAction Stop @srv; return $null }
        '刪除使用者' { Remove-ADUser -Identity $d.Identity -Confirm:$false -ErrorAction Stop @srv; return $null }
        '刪除群組' { Remove-ADGroup -Identity $d.Identity -Confirm:$false -ErrorAction Stop @srv; return $null }
        default { throw "不支援的動作：$($Item.Action)" }
    }
}

function Find-CreatedObject {
    <# 用帳號查物件的 ObjectGUID（唯讀查詢）；找不到回傳 $null #>
    param([string]$SamAccountName)
    if (-not $SamAccountName) { return $null }
    $srv = Get-ADServerParam
    try {
        $o = Get-ADObject -Filter "sAMAccountName -eq '$(ConvertTo-LdapFilterValue $SamAccountName)'" -Properties objectGUID @srv -ErrorAction Stop | Select-Object -First 1
        if ($o) { return [string]$o.objectGUID }
    }
    catch { Write-Verbose "查詢 $SamAccountName 失敗：$($_.Exception.Message)" }
    return $null
}

function Resolve-NewAccountSid {
    <#
        這次才新增的群組 / 使用者，在預覽時還沒有 SID；建立完成後用帳號查出來（只查詢 AD）。
        找不到時丟出錯誤，這一筆權限就不會設定。
    #>
    param([string]$SamAccountName)
    $srv = Get-ADServerParam
    $o = Get-ADObject -Filter "sAMAccountName -eq '$(ConvertTo-LdapFilterValue $SamAccountName)'" -Properties objectSid @srv -ErrorAction Stop | Select-Object -First 1
    if (-not $o -or -not $o.objectSid) { throw "找不到帳戶「$SamAccountName」（可能是前面的新增失敗），沒有設定權限" }
    return [string]$o.objectSid
}

function Edit-FolderSecurity {
    <#
        在記憶體中修改權限清單（還沒有寫入資料夾）：先拿掉 Remove 的項目，再加上 Add 的項目。
        只比對完全相同的項目，其他帳戶、拒絕項目、繼承設定都不會動到。
        參數 Security：Get-FolderSecurity 讀到的物件；Remove / Add：New-AclRecord 格式的陣列
    #>
    param($Security, [object[]]$Remove = @(), [object[]]$Add = @())
    foreach ($x in $Remove) {
        $rule = $Security.AccessRuleFactory((ConvertTo-SidObject $x.Sid), $x.Rights, $false, $x.Inheritance, $x.Propagation, $x.Type)
        [void]$Security.RemoveAccessRuleSpecific($rule)
    }
    foreach ($x in $Add) {
        $rule = $Security.AccessRuleFactory((ConvertTo-SidObject $x.Sid), $x.Rights, $false, $x.Inheritance, $x.Propagation, $x.Type)
        [void]$Security.AddAccessRule($rule)
    }
}

function Save-FolderSecurity {
    <# ★ 整個工具中唯一會寫入資料夾權限的函式（只寫入存取清單，不會變更擁有者或稽核設定） #>
    param([Parameter(Mandatory)][string]$Path, [Parameter(Mandatory)]$Security)
    $dir = New-Object System.IO.DirectoryInfo($Path)
    if ($PSVersionTable.PSVersion.Major -ge 6) { [System.IO.FileSystemAclExtensions]::SetAccessControl($dir, $Security) }
    else { $dir.SetAccessControl($Security) }
}

function Get-AclErrorText {
    <# 把修改權限時的例外轉成看得懂的說明；拒絕存取是最常見的情況，另外說明原因 #>
    param([Parameter(Mandatory)][System.Exception]$Exception)
    $e = $Exception
    while ($e.InnerException) { $e = $e.InnerException }
    if ($e -is [System.UnauthorizedAccessException]) { return '存取被拒：你的帳號不能變更這個資料夾（或底下某些檔案）的權限，需要「完全控制」或是擁有者' }
    return $e.Message
}

function Invoke-FolderPermissionChange {
    <#
        執行同一個資料夾的所有權限變更，合併成一次寫入（資料夾很大時，每寫入一次就要套用到底下所有檔案）。
        步驟：再確認路徑 → 重新讀取權限，和預覽時比對 → 在記憶體中修改 → 寫入 → 重新讀取確認結果。
        參數 Items：同一個資料夾的預覽項目
        回傳 @{ Path; Before; After; Sddl } 給還原清單使用；沒有寫入時回傳 $null。每一筆的結果寫在 Items 的 Result / Message
    #>
    param([Parameter(Mandatory)][object[]]$Items)
    $path = [string]$Items[0].Data.Path
    $written = $null
    $ready = New-Object System.Collections.Generic.List[object]
    try {
        $check = Resolve-FolderPath $path
        if ($check.Error) { throw $check.Error }
        $sec = Get-FolderSecurity -Path $path
        $beforeRules = @(Read-SecurityRule $sec)
        $before = ConvertTo-AclText -Rules $beforeRules -Protected ([bool]$sec.AreAccessRulesProtected)
        if ($before -ne [string]$Items[0].Data.ExpectedText) { throw '預覽之後，這個資料夾的權限被改過了，為了避免蓋掉別人的變更，沒有執行；請重新預覽' }
        $sddl = [string]$sec.GetSecurityDescriptorSddlForm([System.Security.AccessControl.AccessControlSections]::Access)

        foreach ($it in $Items) {
            try {
                $add = @($it.Data.Add)
                if ($add.Count -gt 0 -and -not $it.Data.AccountSid -and $it.Data.AccountSam) {
                    $sid = Resolve-NewAccountSid $it.Data.AccountSam
                    $add = @(foreach ($x in $add) { New-AclRecord -Sid $sid -Type $x.Type -Rights $x.Rights -Inheritance $x.Inheritance -Propagation $x.Propagation })
                }
                foreach ($x in @($it.Data.Remove) + $add) { if ($it.Action -ne '還原權限' -and $script:ProtectedSids.ContainsKey($x.Sid)) { throw "不允許變更 $($script:ProtectedSids[$x.Sid]) 的權限" } }
                Edit-FolderSecurity -Security $sec -Remove @($it.Data.Remove) -Add $add
                $ready.Add($it)
            }
            catch { $it.Result = '失敗'; $it.Message = $_.Exception.Message }
        }
        if ($ready.Count -eq 0) { return $null }

        $newRules = @(Read-SecurityRule $sec)
        if (@($newRules | Where-Object { $_.Type -eq 'Allow' }).Count -eq 0) { throw '這樣會移除所有人的權限，沒有執行' }
        $target = ConvertTo-AclText -Rules $newRules -Protected ([bool]$sec.AreAccessRulesProtected)
        Save-FolderSecurity -Path $path -Security $sec
        $written = @{ Path = $path; Before = $before; After = $target; Sddl = $sddl }

        # 寫入後重新讀取，確認結果和預期相同（部分 NAS 會自行調整權限）
        $after = Get-FolderSecurity -Path $path
        $written.After = ConvertTo-AclText -Rules @(Read-SecurityRule $after) -Protected ([bool]$after.AreAccessRulesProtected)
        if ($written.After -ne $target) { throw '已經寫入，但重新讀取的權限和預期不同，請到檔案總管的「安全性」頁籤確認（已列入還原清單）' }
        foreach ($it in $ready) { $it.Result = '成功' }
    }
    catch {
        $msg = Get-AclErrorText $_.Exception
        # 寫入到一半失敗（例如底下有檔案沒有權限）時，資料夾本身可能已經改了：重新讀取，有改變就列入還原清單
        if (-not $written -and $ready.Count -gt 0) {
            try {
                $now = Get-FolderSecurity -Path $path
                $nowText = ConvertTo-AclText -Rules @(Read-SecurityRule $now) -Protected ([bool]$now.AreAccessRulesProtected)
                if ($nowText -ne $before) {
                    $written = @{ Path = $path; Before = $before; After = $nowText; Sddl = $sddl }
                    $msg += '（資料夾本身的權限已改變，已列入還原清單）'
                }
            }
            catch { Write-Verbose "重新讀取 $path 失敗：$($_.Exception.Message)" }
        }
        foreach ($it in $Items) { if (-not $it.Result) { $it.Result = '失敗'; $it.Message = $msg } }
    }
    return $written
}

function Invoke-ADChangePlan {
    <#
        依序執行計畫中「將執行」的項目：先執行全部 AD 變更，再依資料夾修改權限（修改前先備份）。
        回傳 @{ Items; UndoPath; BackupPath; ReportFiles }
    #>
    param([Parameter(Mandatory)][object[]]$Plan, [securestring]$Password, [string]$Folder)
    if (-not $Folder) { $Folder = Get-DefaultExportFolder }
    $run = @($Plan | Where-Object { $_.Status -eq '將執行' })
    $permItems = @($run | Where-Object { $script:PermissionActions -contains $_.Action })
    $todo = @($run | Where-Object { $script:PermissionActions -notcontains $_.Action } | Sort-Object @{ Expression = { $script:ActionOrder[$_.Action] } }, No)
    $done = New-Object System.Collections.Generic.List[object]
    $i = 0
    foreach ($it in $todo) {
        $i++
        Write-Progress -Activity '正在執行變更' -Status "$($it.Action)：$($it.Target)" -PercentComplete ([int](100 * $i / [Math]::Max(1, $todo.Count)))
        try {
            $o = Invoke-ADChangeItem -Item $it -Password $Password
            $it.Result = '成功'
            if ($o -and $o.ObjectGUID) { $it | Add-Member -NotePropertyName CreatedGuid -NotePropertyValue ([string]$o.ObjectGUID) -Force }
            $done.Add($it)
        }
        catch {
            $it.Result = '失敗'
            $it.Message = $_.Exception.Message
            # New-ADUser 會先建立帳號再設定密碼：密碼被擋下時，帳號已經以「停用」狀態建立。
            # 這種情況要把物件列入還原清單，才能用 [8] 刪除後修正再匯入。
            if ($it.Action -eq '新增使用者' -or $it.Action -eq '新增群組') {
                $left = Find-CreatedObject -SamAccountName $it.Data.SamAccountName
                if ($left) {
                    $it | Add-Member -NotePropertyName CreatedGuid -NotePropertyValue $left -Force
                    $it.Message += '（物件已建立但沒有完成設定，已列入還原清單；可用管理選單 [8] 刪除後修正再匯入）'
                    $done.Add($it)
                }
            }
        }
        Write-QueryLog -Action "AD 變更：$($it.Action)（$($it.Result)）" -Target "$($it.Target) $($it.Detail)"
    }

    # 資料夾權限：先備份，再逐一資料夾執行（同一個資料夾的變更合併成一次寫入）
    $permDone = New-Object System.Collections.Generic.List[object]
    $backup = $null
    if ($permItems.Count -gt 0) {
        try { $backup = Save-PermissionBackup -Items $permItems -Folder $Folder }
        catch {
            foreach ($it in $permItems) { $it.Result = '失敗'; $it.Message = "無法儲存權限備份，所以沒有修改權限：$($_.Exception.Message)" }
        }
        $byFolder = [ordered]@{}
        foreach ($it in @($permItems | Where-Object { -not $_.Result })) {
            $k = ([string]$it.Data.Path).ToLowerInvariant()
            if (-not $byFolder.Contains($k)) { $byFolder[$k] = New-Object System.Collections.Generic.List[object] }
            $byFolder[$k].Add($it)
        }
        $i = 0
        foreach ($k in $byFolder.Keys) {
            $i++
            Write-Progress -Activity '正在執行變更' -Status "修改資料夾權限：$($byFolder[$k][0].Target)（檔案很多時需要一段時間，請不要關閉視窗）" -PercentComplete ([int](100 * $i / $byFolder.Count))
            $x = Invoke-FolderPermissionChange -Items $byFolder[$k].ToArray()
            if ($x) { $permDone.Add($x) }
        }
        foreach ($it in $permItems) { Write-QueryLog -Action "資料夾權限：$($it.Action)（$($it.Result)）" -Target "$($it.Target) $($it.Detail)" }
    }
    Write-Progress -Activity '正在執行變更' -Completed
    foreach ($it in $Plan) {
        if (-not $it.Result) { $it.Result = "未執行（$($it.Status)）"; $it.Message = $it.Reason }
    }
    $undo = Save-UndoList -Done $done.ToArray() -Permissions $permDone.ToArray() -Folder $Folder
    if ($undo) { $script:Mgmt.LastUndoPath = $undo }
    $report = @()
    try { $report = @(Export-QueryReport -Kind PlanResult -InputObject $Plan -Title '執行結果' -Folder $Folder -Format Both) } catch { Write-Verbose "儲存執行結果失敗：$($_.Exception.Message)" }
    [pscustomobject]@{ Items = $Plan; UndoPath = $undo; BackupPath = $backup; ReportFiles = $report }
}

# ---------------------------------------------------------------------------
# 8. 預覽與確認畫面
# ---------------------------------------------------------------------------
function New-DiffWriter {
    <#
        建立預覽畫面用的「輸出器」：一行一行輸出，超過一頁時暫停詢問是否繼續（與表格的分頁規則相同）。
        回傳：@{ Lines（已輸出行數）; Stopped（使用者選擇不再顯示） }，搭配 Write-DiffLine 使用
    #>
    @{ Lines = 0; PageSize = [Math]::Max(15, (Get-ConsoleHeight) - 6); Stopped = $false }
}

function New-DiffPart {
    <#
        預覽畫面一行中的一個片段：文字與顏色（顏色空白 = 預設顏色）。
        用物件而不是陣列表示，避免 PowerShell 把只有一個元素的巢狀陣列攤平。
    #>
    param([string]$Text, [string]$Color = '')
    [pscustomobject]@{ Text = $Text; Color = $Color }
}

function Write-DiffLine {
    <#
        預覽畫面輸出一行。每一行由數個片段（New-DiffPart）組成，每個片段可以有自己的顏色。
        參數 Writer：New-DiffWriter 建立的輸出器
        參數 Parts：片段陣列；不傳表示輸出空白行
        回傳：$false 表示使用者選擇停止顯示，後面的內容不用再輸出
    #>
    param($Writer, [object[]]$Parts = @())
    if ($Writer.Stopped) { return $false }
    if ($Writer.Lines -gt 0 -and ($Writer.Lines % $Writer.PageSize) -eq 0) {
        $more = Read-Host '  -- 按 Enter 繼續顯示，輸入 Q 略過其餘預覽（不影響執行） --'
        if ("$more".Trim() -match '^(q|quit)$') {
            $Writer.Stopped = $true
            Write-Status '其餘預覽未顯示；可用 [T] 表格檢視、[S] 開視窗或 [E] 匯出查看完整內容。' -Level Hint
            return $false
        }
    }
    $Writer.Lines++
    $n = @($Parts).Count
    for ($i = 0; $i -lt $n; $i++) {
        $text = [string]$Parts[$i].Text
        $color = [string]$Parts[$i].Color
        $last = ($i -eq $n - 1)
        if ($color) { Write-Host $text -NoNewline:(-not $last) -ForegroundColor $color }
        else { Write-Host $text -NoNewline:(-not $last) }
    }
    if ($n -eq 0) { Write-Host '' }
    return $true
}

function Write-DiffFields {
    <#
        在物件下方列出欄位（只列有值的欄位），標籤對齊，例如：
              OU    ：台北/財務部/群組
              描述  ：財務部共用資料夾讀寫
        參數 Fields：[ordered] 欄位名稱 → 值
    #>
    param($Writer, $Fields)
    $keys = @($Fields.Keys | Where-Object { "$($Fields[$_])" -ne '' })
    $w = 0
    foreach ($k in $keys) { $w = [Math]::Max($w, (Get-DisplayWidth $k)) }
    foreach ($k in $keys) {
        if (-not (Write-DiffLine $Writer @((New-DiffPart ('      ' + (Format-Cell $k $w) + '：') 'DarkGray'), (New-DiffPart ([string]$Fields[$k]))))) { return }
    }
}

function Get-PlanItemLabel {
    <#
        預覽中「不會執行」清單的對象文字：加入 / 移除成員要同時看到群組與成員，例如「Finance-RO ← PC01$（電腦）」；
        資料夾權限要看到資料夾與帳戶；其他動作就是對象本身。
    #>
    param($Item)
    if (($Item.Action -eq '加入成員' -or $Item.Action -eq '移除成員') -and $Item.Data.MemberLabel) { return "$($Item.Target) ← $($Item.Data.MemberLabel)" }
    if ($script:PermissionActions -contains $Item.Action -and $Item.Data.AccountLabel) { return "$($Item.Target) ← $($Item.Data.AccountLabel)" }
    return [string]$Item.Target
}

function Get-ChangeScopeText {
    <# 這份預覽會動到什麼，用在「修改」兩個字後面的畫面文字；英文字母前面含一個空格 #>
    param([object[]]$Plan)
    $perm = @($Plan | Where-Object { $script:PermissionActions -contains $_.Action }).Count
    if ($perm -eq 0) { return ' AD' }
    if ($perm -eq $Plan.Count) { return '資料夾權限' }
    return ' AD 與資料夾權限'
}

function Write-DiffNotes {
    <#
        在權限變更下方列出要注意的事（黃色）。
        參數 Notes：提醒文字的陣列；回傳 $false 表示使用者選擇停止顯示
    #>
    param($Writer, [object[]]$Notes = @())
    foreach ($n in @($Notes | Where-Object { $_ })) { if (-not (Write-DiffLine $Writer @((New-DiffPart "        注意：$n" 'Yellow')))) { return $false } }
    return $true
}

function Get-FolderCountText {
    <# 資料夾底下的項目數說明，例如「底下約 1,234 個檔案與子資料夾」；沒有計算時回傳空字串 #>
    param($Count)
    if (-not $Count -or $Count.Count -eq 0) { return '' }
    if ($Count.More) { return "底下超過 $('{0:N0}' -f $Count.Count) 個檔案與子資料夾，執行可能需要一段時間" }
    return "底下 $('{0:N0}' -f $Count.Count) 個檔案與子資料夾"
}

function Show-PermissionDiff {
    <#
        變更清單中「資料夾權限」的部分：依資料夾歸類，每個資料夾下列出
          + 新增權限（綠色）、→ 變更權限（黃色，顯示 原本 → 變更後）、- 移除權限（紅色）
        參數 Items：將執行的權限項目；Writer：New-DiffWriter 建立的輸出器
        回傳：$false 表示使用者選擇停止顯示
    #>
    param($Writer, [object[]]$Items)
    if ($Items.Count -eq 0) { return $true }
    Write-DiffLine $Writer @() | Out-Null
    if (-not (Write-DiffLine $Writer @((New-DiffPart " ■ 資料夾權限（$($Items.Count) 筆）" 'Cyan'), (New-DiffPart '　套用到此資料夾、子資料夾及檔案（已中斷繼承的子資料夾除外）' 'DarkGray')))) { return $false }
    $byFolder = [ordered]@{}
    foreach ($it in $Items) {
        $k = ([string]$it.Data.Path).ToLowerInvariant()
        if (-not $byFolder.Contains($k)) { $byFolder[$k] = New-Object System.Collections.Generic.List[object] }
        $byFolder[$k].Add($it)
    }
    foreach ($k in $byFolder.Keys) {
        $first = $byFolder[$k][0]
        $countText = Get-FolderCountText $first.Data.FolderCount
        if (-not (Write-DiffLine $Writer @((New-DiffPart '  資料夾 '), (New-DiffPart $first.Target 'White'), (New-DiffPart $(if ($countText) { "　$countText" } else { '' }) $(if ($first.Data.FolderCount.More) { 'Yellow' } else { 'DarkGray' }))))) { return $false }
        foreach ($it in $byFolder[$k]) {
            $sign, $color = switch ($it.Action) { '新增權限' { '+', 'Green' } '移除權限' { '-', 'Red' } default { '→', 'Yellow' } }
            foreach ($line in $(if ($it.Action -eq '還原權限') { @($it.Data.Lines) } else { @([pscustomobject]@{ Sign = $sign; Text = "$($it.Data.AccountLabel)：$($it.Data.ChangeText)" }) })) {
                $lineColor = if ($line.Sign -eq '+') { 'Green' } elseif ($line.Sign -eq '-') { 'Red' } else { $color }
                if (-not (Write-DiffLine $Writer @((New-DiffPart "    $($line.Sign) " $lineColor), (New-DiffPart $line.Text $lineColor), (New-DiffPart "  [$($it.Source)]" 'DarkGray')))) { return $false }
            }
            if (-not (Write-DiffNotes $Writer @($it.Data.Notes))) { return $false }
        }
    }
    return $true
}

function Show-PlanDiff {
    <#
        以「變更清單」的方式顯示預覽，清楚看出會改動哪裡：
          ■ 依動作分組（新增群組 → 新增使用者 → 加入成員 → 移除成員 → 搬移物件 → 刪除 → 資料夾權限）
          + 新增 / 加入（綠色）、- 移除 / 刪除（紅色）、→ 搬移（黃色）
          每個物件下方列出要寫入的欄位；加入 / 移除成員依群組歸類
          最後列出「不會執行」的項目（略過、錯誤）與原因
        參數 Plan：New-ChangePlan / New-UndoPlan 建立的預覽清單
    #>
    param([object[]]$Plan)
    $wr = New-DiffWriter
    $active = @($Plan | Where-Object { $_.Status -eq '將執行' -or $_.Status -eq '需確認' })
    $src = { param($it) "  [$($it.Source)]" }

    foreach ($action in @('新增群組', '新增使用者', '加入成員', '移除成員', '搬移物件', '刪除使用者', '刪除群組')) {
        $items = @($active | Where-Object Action -eq $action)
        if ($items.Count -eq 0) { continue }
        Write-DiffLine $wr @() | Out-Null
        if (-not (Write-DiffLine $wr @((New-DiffPart " ■ $action（$($items.Count) 筆）" 'Cyan')))) { return }

        switch ($action) {
            '新增群組' {
                foreach ($it in $items) {
                    $d = $it.Data
                    if (-not (Write-DiffLine $wr @((New-DiffPart '  + ' 'Green'), (New-DiffPart $it.Target 'Green'), (New-DiffPart (& $src $it) 'DarkGray')))) { return }
                    $typeText = "$($d.ScopeText)　類型：$($d.CategoryText)"
                    Write-DiffFields $wr ([ordered]@{ 'OU' = $d.OUText; '範圍' = $typeText; '顯示名稱' = $d.DisplayName; '描述' = $d.Description; '附註' = $d.Info })
                }
            }
            '新增使用者' {
                foreach ($it in $items) {
                    $d = $it.Data
                    if (-not (Write-DiffLine $wr @((New-DiffPart '  + ' 'Green'), (New-DiffPart $it.Target 'Green'), (New-DiffPart (& $src $it) 'DarkGray')))) { return }
                    Write-DiffFields $wr ([ordered]@{
                            'OU' = $d.OUText; 'UPN' = $d.UserPrincipalName; '部門' = $d.Department; '職稱' = $d.Title; '公司' = $d.Company
                            '辦公室' = $d.Office; 'Email' = $d.EmailAddress; '電話' = $d.OfficePhone; '手機' = $d.MobilePhone; '員工編號' = $d.EmployeeID
                            '主管' = $d.ManagerText; '描述' = $d.Description; '附註' = $d.Info
                            '帳號到期日' = $(if ($d.ExpireText) { "可使用到 $($d.ExpireText)" } else { '' })
                            '狀態' = $(if ($d.Enabled -eq $false) { '建立後停用' } else { '' })
                            '初始密碼' = '（執行時輸入的共用密碼，第一次登入必須變更）'
                        })
                }
            }
            { $_ -eq '加入成員' -or $_ -eq '移除成員' } {
                $sign = if ($action -eq '加入成員') { '+' } else { '-' }
                $color = if ($action -eq '加入成員') { 'Green' } else { 'Red' }
                # 依群組歸類，群組的順序照清單中出現的先後（不用 Group-Object：它會依名稱排序）
                $byGroup = [ordered]@{}
                foreach ($it in $items) {
                    $k = [string]$it.Data.GroupSam
                    if (-not $byGroup.Contains($k)) { $byGroup[$k] = New-Object System.Collections.Generic.List[object] }
                    $byGroup[$k].Add($it)
                }
                foreach ($k in $byGroup.Keys) {
                    $members = $byGroup[$k]
                    $newTag = if ($members[0].Data.GroupIsNew) { '（這次新增的群組）' } else { '' }
                    if (-not (Write-DiffLine $wr @((New-DiffPart '  群組 '), (New-DiffPart $k 'White'), (New-DiffPart $newTag 'DarkGray')))) { return }
                    foreach ($it in $members) {
                        $memberTag = if ($it.Data.MemberIsNew) { '（這次新增）' } else { '' }
                        if (-not (Write-DiffLine $wr @((New-DiffPart "    $sign " $color), (New-DiffPart $it.Data.MemberLabel $color), (New-DiffPart $memberTag 'DarkGray'), (New-DiffPart (& $src $it) 'DarkGray')))) { return }
                    }
                }
            }
            '搬移物件' {
                foreach ($it in $items) {
                    $d = $it.Data
                    if (-not (Write-DiffLine $wr @((New-DiffPart '  → ' 'Yellow'), (New-DiffPart $it.Target 'Yellow'), (New-DiffPart (& $src $it) 'DarkGray')))) { return }
                    if (-not (Write-DiffLine $wr @((New-DiffPart '      '), (New-DiffPart $d.ActualText 'White'), (New-DiffPart '  →  ' 'Yellow'), (New-DiffPart $d.TargetText 'White')))) { return }
                    if ($it.Status -eq '需確認') {
                        if (-not (Write-DiffLine $wr @((New-DiffPart "      需確認：Excel 填的目前 OU 是「$($d.SourceText)」，物件實際在「$($d.ActualText)」" 'Yellow')))) { return }
                    }
                }
            }
            default {
                # 刪除使用者 / 刪除群組（還原清單）
                foreach ($it in $items) {
                    if (-not (Write-DiffLine $wr @((New-DiffPart '  - ' 'Red'), (New-DiffPart $it.Target 'Red'), (New-DiffPart (& $src $it) 'DarkGray')))) { return }
                    if ($it.Reason) { if (-not (Write-DiffLine $wr @((New-DiffPart "      $($it.Reason)" 'Yellow')))) { return } }
                }
            }
        }
    }

    # 資料夾權限：新增 / 變更 / 移除放在一起，依資料夾歸類
    if (-not (Show-PermissionDiff $wr @($active | Where-Object { $script:PermissionActions -contains $_.Action }))) { return }

    if ($active.Count -eq 0) {
        Write-DiffLine $wr @() | Out-Null
        Write-DiffLine $wr @((New-DiffPart "  （沒有任何會修改$("$(Get-ChangeScopeText $Plan) 的" -replace '權限 的', '權限的')項目）" 'DarkGray')) | Out-Null
    }

    # 不會執行的項目：略過與錯誤，附上原因
    $skipped = @($Plan | Where-Object Status -eq '略過')
    $errors = @($Plan | Where-Object Status -eq '錯誤')
    if ($skipped.Count + $errors.Count -gt 0) {
        Write-DiffLine $wr @() | Out-Null
        if (-not (Write-DiffLine $wr @((New-DiffPart " ■ 不會執行（略過 $($skipped.Count)、錯誤 $($errors.Count)）" 'Cyan')))) { return }
        foreach ($it in $errors) {
            if (-not (Write-DiffLine $wr @((New-DiffPart '  錯誤  ' 'Red'), (New-DiffPart "$($it.Action) $(Get-PlanItemLabel $it)：" 'Red'), (New-DiffPart $it.Reason), (New-DiffPart (& $src $it) 'DarkGray')))) { return }
        }
        foreach ($it in $skipped) {
            if (-not (Write-DiffLine $wr @((New-DiffPart '  略過  ' 'DarkGray'), (New-DiffPart "$($it.Action) $(Get-PlanItemLabel $it)：$($it.Reason)" 'DarkGray'), (New-DiffPart (& $src $it) 'DarkGray')))) { return }
        }
    }
}

function Write-PlanSummary {
    <#
        在預覽清單下方顯示統計：共幾筆、將執行、需確認、略過、錯誤各幾筆（不同顏色）。
    #>
    param([object[]]$Plan)
    $run = @($Plan | Where-Object Status -eq '將執行').Count
    $skip = @($Plan | Where-Object Status -eq '略過').Count
    $err = @($Plan | Where-Object Status -eq '錯誤').Count
    $ask = @($Plan | Where-Object Status -eq '需確認').Count
    Write-Host ''
    Write-Host '  共 ' -NoNewline; Write-Host "$($Plan.Count)" -NoNewline -ForegroundColor Cyan; Write-Host ' 筆：' -NoNewline
    Write-Host "將執行 $run" -NoNewline -ForegroundColor Green; Write-Host '　' -NoNewline
    if ($ask -gt 0) { Write-Host "需確認 $ask" -NoNewline -ForegroundColor Yellow; Write-Host '　' -NoNewline }
    Write-Host "略過 $skip" -NoNewline -ForegroundColor DarkGray; Write-Host '　' -NoNewline
    if ($err -gt 0) { Write-Host "錯誤 $err" -ForegroundColor Red } else { Write-Host "錯誤 0" }
}

function Get-ActionSummaryText {
    <#
        把要執行的項目統計成一句話，例如「新增群組 1 筆、加入成員 5 筆」，顯示在確認畫面。
    #>
    param([object[]]$Items)
    $parts = foreach ($a in @('新增群組', '新增使用者', '加入成員', '移除成員', '搬移物件', '刪除使用者', '刪除群組') + $script:PermissionActions) {
        $n = @($Items | Where-Object Action -eq $a).Count
        if ($n -gt 0) { "$a $n 筆" }
    }
    return (@($parts) -join '、')
}

function Read-InitialPassword {
    <# 輸入新帳號的初始密碼（畫面不顯示，不會存到任何檔案）；直接按 Enter 取消 #>
    while ($true) {
        $p1 = Read-Host '  請輸入新帳號的初始密碼（畫面不會顯示；直接按 Enter 取消）' -AsSecureString
        if (-not $p1 -or $p1.Length -eq 0) { return $null }
        $p2 = Read-Host '  請再輸入一次確認' -AsSecureString
        if ((ConvertFrom-SecurePlain $p1) -ceq (ConvertFrom-SecurePlain $p2)) {
            Write-Status '使用者第一次登入時必須變更密碼。' -Level Hint
            return $p1
        }
        Write-Status '兩次輸入的密碼不一樣，請重新輸入。' -Level Warn
    }
}

function Invoke-PlanReview {
    <#
    .SYNOPSIS
        顯示變更預覽（不會修改 AD 與資料夾權限），使用者確認並輸入大寫 YES 後才執行。
        回傳執行結果；取消時回傳 $null。
    #>
    [CmdletBinding()]
    param([Parameter(Mandatory)][object[]]$Plan, [securestring]$Password, [string]$Title = '變更預覽')
    $current = $Plan
    $scope = Get-ChangeScopeText $Plan
    $first = $true
    while ($true) {
        if ($first) {
            Write-Section "$Title（預覽，尚未修改$scope）"
            Write-Status '+ 新增 / 加入　- 移除 / 刪除　→ 搬移 / 變更；[來源] 是 Excel 的工作表與列號' -Level Hint
            Show-PlanDiff -Plan $Plan
            Write-PlanSummary -Plan $Plan
            $err = @($Plan | Where-Object Status -eq '錯誤').Count
            if ($err -gt 0) { Write-Status "有 $err 筆錯誤，這些不會執行。可以修正後重新匯入，或只執行其他項目。" -Level Warn }
            Confirm-PendingMove -Plan $Plan
            $first = $false
        }
        $run = @($Plan | Where-Object Status -eq '將執行')
        $opts = @()
        if ($run.Count -gt 0) { $opts += "X|確認並執行（$($run.Count) 筆）" }
        $opts += 'A|重新顯示變更清單', 'T|表格檢視', 'R|只看錯誤與略過', 'E|匯出預覽', 'S|開視窗檢視', 'B|取消（不做任何變更）'
        Show-Options $opts
        $c = (Read-Choice '請選擇').ToUpperInvariant()
        switch ($c) {
            'X' {
                if ($run.Count -eq 0) { Write-Status '沒有可以執行的項目。' -Level Warn; break }
                Write-Section '確認執行'
                Write-Status "即將修改${scope}：$(Get-ActionSummaryText $run)" -Level Warn
                $err = @($Plan | Where-Object Status -eq '錯誤').Count
                if ($err -gt 0) { Write-Status "另外有 $err 筆錯誤不會執行。" -Level Hint }
                $perm = @($run | Where-Object { $script:PermissionActions -contains $_.Action })
                if ($perm.Count -gt 0) {
                    Write-Status '資料夾權限會套用到底下的檔案與子資料夾；修改前會先備份原本的權限，備份失敗就不會修改。' -Level Hint
                    if (@($perm | Where-Object { $_.Data.FolderCount.More }).Count -gt 0) { Write-Status '有資料夾底下的檔案很多，執行可能需要一段時間，請不要中途關閉視窗。' -Level Warn }
                }
                $ans = Read-Host '  確認無誤請輸入大寫 YES 執行，輸入其他內容取消'
                if ("$ans".Trim() -ceq 'YES') {
                    $res = Invoke-ADChangePlan -Plan $Plan -Password $Password
                    $done = @($res.Items | Where-Object { $_.Result -eq '成功' -or $_.Result -eq '失敗' })
                    Show-Table -Rows $done -Kind PlanResult -Title '執行結果'
                    $ok = @($done | Where-Object Result -eq '成功').Count
                    $fail = @($done | Where-Object Result -eq '失敗').Count
                    if ($fail -eq 0) { Write-Status "全部完成：成功 $ok 筆。" -Level Ok }
                    else { Write-Status "成功 $ok 筆，失敗 $fail 筆（失敗原因請看上表「訊息」欄）。" -Level Warn }
                    foreach ($f in @($res.ReportFiles)) { Write-Status "執行結果報表：$f" -Level Hint }
                    if ($res.BackupPath) { Write-Status "修改前的權限備份：$($res.BackupPath)" -Level Hint }
                    if ($res.UndoPath) { Write-Status "還原清單：$($res.UndoPath)（需要復原時，用管理選單 [8] 載入）" -Level Hint }
                    return $res
                }
                Write-Status "已取消，沒有修改$scope。" -Level Ok
            }
            'R' {
                $current = @($Plan | Where-Object { $_.Status -ne '將執行' })
                Show-Table -Rows $current -Kind Plan -Title "$Title（錯誤與略過）"
            }
            'A' { $current = $Plan; Write-Section "$Title（預覽，尚未修改$scope）"; Show-PlanDiff -Plan $Plan; Write-PlanSummary -Plan $Plan }
            'T' { $current = $Plan; Show-Table -Rows $current -Kind Plan -Title "$Title（表格）"; Write-PlanSummary -Plan $Plan }
            'E' { Read-ExportChoice -Rows $current -Kind Plan -Title '變更預覽' -Subtitle "預覽，尚未修改$scope" }
            'S' { Show-Result -Rows $current -Kind Plan -Title $Title }
            'B' { Write-Status "已取消，沒有修改$scope。" -Level Ok; return $null }
            default { Write-Status '請輸入選單上的代號。' -Level Warn }
        }
    }
}

# ---------------------------------------------------------------------------
# 9. 管理選單
# ---------------------------------------------------------------------------
function Read-Field {
    <#
        單筆輸入表單用：讀取一個欄位；直接按 Enter 時使用預設值。
        參數 Label：欄位名稱；Default：預設值；Required：必填時在提示中說明「直接按 Enter 取消」
    #>
    param([string]$Label, [string]$Default = '', [switch]$Required)
    $hint = ''
    if ($Default) { $hint = "（直接按 Enter = $Default）" }
    elseif ($Required) { $hint = '（必填，直接按 Enter 取消）' }
    $v = Read-Choice "$Label$hint"
    if (-not $v) { $v = $Default }
    return $v
}

function Read-OU {
    <#
        單筆輸入表單用：讀取 OU（可用 台北/財務部/帳號 或完整 DN）；會記住上一次輸入的 OU 當預設值。
        參數 Kind：群組 / 使用者 / 搬移（決定提示中的例子，並分開記住各自上一次的 OU）
    #>
    param([string]$Kind = '群組')
    $sample = if ($Kind -eq '群組') { '台北/財務部/群組' } else { '台北/財務部/帳號' }
    $def = $script:Mgmt["LastOU_$Kind"]
    $v = Read-Field -Label "OU（例如 $sample，或完整的 DN）" -Default $def -Required
    if ($v) { $script:Mgmt["LastOU_$Kind"] = $v }
    return $v
}

function Invoke-NewGroupForm {
    <#
        管理選單 [1] 新增群組（單筆）：逐欄詢問 → 建立預覽 → 確認後執行。
    #>
    Write-Section '新增群組（單筆）'
    $name = Read-Field -Label '群組名稱' -Required
    if (-not $name) { return }
    $sam = Read-Field -Label '帳號（sAMAccountName）' -Default $name
    $ou = Read-OU -Kind '群組'
    if (-not $ou) { return }
    $scope = switch (Read-Choice '範圍：[1] 全域  [2] 網域本機  [3] 萬用（直接按 Enter = 1）') { '2' { '網域本機' } '3' { '萬用' } default { '全域' } }
    $cat = switch (Read-Choice '類型：[1] 安全性  [2] 發佈（直接按 Enter = 1）') { '2' { '發佈' } default { '安全性' } }
    $row = [pscustomobject]@{
        Source = '手動輸入'; Name = $name; SamAccountName = $sam; Path = $ou; Scope = $scope; Category = $cat
        DisplayName = ''; Description = (Read-Choice '描述（可空白）'); Info = (Read-Choice '附註（可空白）')
        Members = (Read-Choice '要加入的成員（帳號，多個用 ; 分隔，可空白）'); MemberOf = (Read-Choice '要把這個群組加入哪些群組（多個用 ; 分隔，可空白）')
    }
    $plan = New-ChangePlan -GroupRows @($row)
    [void](Invoke-PlanReview -Plan $plan -Title '新增群組')
}

function Invoke-NewUserForm {
    <#
        管理選單 [2] 新增使用者（單筆）：逐欄詢問 → 輸入初始密碼 → 建立預覽 → 確認後執行。
    #>
    Write-Section '新增使用者（單筆）'
    $sam = Read-Field -Label '帳號（最多 20 個字元）' -Required
    if (-not $sam) { return }
    $sur = Read-Choice '姓'
    $given = Read-Choice '名'
    $display = Read-Field -Label '顯示名稱' -Default ("$sur$given".Trim())
    $ou = Read-OU -Kind '使用者'
    if (-not $ou) { return }
    $row = [pscustomobject]@{
        Source = '手動輸入'; SamAccountName = $sam; Surname = $sur; GivenName = $given; DisplayName = $display; Path = $ou
        UserPrincipalName = ''; EmailAddress = (Read-Choice 'Email（可空白）'); Department = (Read-Choice '部門（可空白）'); Title = (Read-Choice '職稱（可空白）')
        Company = ''; Office = ''; OfficePhone = (Read-Choice '電話（可空白）'); MobilePhone = ''; EmployeeID = (Read-Choice '員工編號（可空白）')
        Manager = (Read-Choice '主管帳號（可空白）'); Description = (Read-Choice '描述（可空白）'); Info = (Read-Choice '附註（可空白）')
        AccountExpirationDate = (Read-Choice '帳號到期日（例如 2026-12-31，可空白）'); Enabled = '是'
        MemberOf = (Read-Choice '要加入的群組（多個用 ; 分隔，可空白）')
    }
    $pw = Read-InitialPassword
    if (-not $pw) { Write-Status '已取消。' -Level Hint; return }
    $plan = New-ChangePlan -UserRows @($row) -Password $pw
    [void](Invoke-PlanReview -Plan $plan -Password $pw -Title '新增使用者')
}

function Invoke-AddMemberForm {
    <#
        管理選單 [3] 加入成員到群組：選擇群組 → 輸入成員（可多個）→ 建立預覽 → 確認後執行。
    #>
    Write-Section '加入成員到群組'
    $g = Select-GroupInteractive
    if (-not $g) { return }
    $text = Read-Choice "要加入「$($g.Name)」的成員（帳號、群組或電腦名稱，多個用 ; 分隔）"
    $names = Split-NameList $text
    if ($names.Count -eq 0) { return }
    $rows = @(foreach ($n in $names) { [pscustomobject]@{ Source = '手動輸入'; Group = $g.SamAccountName; Member = $n } })
    $plan = New-ChangePlan -AddMemberRows $rows
    [void](Invoke-PlanReview -Plan $plan -Title "加入成員到 $($g.Name)")
}

function Invoke-RemoveMemberForm {
    <#
        管理選單 [4] 從群組移除成員：選擇群組 → 列出目前成員 → 用編號或帳號選擇 → 建立預覽 → 確認後執行。
    #>
    Write-Section '從群組移除成員'
    $g = Select-GroupInteractive
    if (-not $g) { return }
    $members = @(Get-GroupMemberDetail -Identity $g.DistinguishedName)
    if ($members.Count -eq 0) { Write-Status "群組「$($g.Name)」沒有直接成員。" -Level Warn; return }
    Show-Table -Rows $members -Kind Member -Title "群組「$($g.Name)」的直接成員"
    $text = Read-Choice '要移除哪些成員？輸入編號（例如 1,3,5）或帳號（多個用 ; 分隔），直接按 Enter 取消'
    if (-not $text) { return }
    $names = New-Object System.Collections.Generic.List[string]
    foreach ($t in (Split-NameList $text)) {
        $n = 0
        if ([int]::TryParse($t, [ref]$n) -and $n -ge 1 -and $n -le $members.Count) {
            $m = $members[$n - 1]
            $names.Add($(if ($m.SamAccountName) { $m.SamAccountName } else { $m.DistinguishedName }))
        }
        else { $names.Add($t) }
    }
    $rows = @(foreach ($n in $names) { [pscustomobject]@{ Source = '手動輸入'; Group = $g.SamAccountName; Member = $n } })
    $plan = New-ChangePlan -RemoveMemberRows $rows
    [void](Invoke-PlanReview -Plan $plan -Title "從 $($g.Name) 移除成員")
}

function Invoke-MoveForm {
    <#
        管理選單 [5] 搬移物件到其他 OU：輸入物件（可多個）與目標 OU → 建立預覽（會顯示目前位置）→ 確認後執行。
    #>
    Write-Section '搬移物件到其他 OU'
    $text = Read-Field -Label '要搬移的物件（帳號、電腦名稱、名稱或 DN，多個用 ; 分隔）' -Required
    $names = Split-NameList $text
    if ($names.Count -eq 0) { return }
    $tgt = Read-OU -Kind '搬移'
    if (-not $tgt) { return }
    $rows = @(foreach ($n in $names) { [pscustomobject]@{ Source = '手動輸入'; Object = $n; SourceOU = ''; TargetOU = $tgt } })
    $plan = New-ChangePlan -MoveRows $rows
    [void](Invoke-PlanReview -Plan $plan -Title '搬移物件')
}

function Show-FolderAclList {
    <#
        列出資料夾目前的權限，每一筆加上編號，給「修改資料夾權限」挑選。
        參數 Rules：Get-FolderAclState 的 Rules
        回傳：可以用編號挑選移除的帳戶（直接設定、允許、不是 SYSTEM / Administrators），順序與畫面上的編號相同
    #>
    param([object[]]$Rules, [string]$Path, [bool]$Protected)
    Write-Section "目前的權限：$Path"
    Write-Status $(if ($Protected) { '這個資料夾已中斷繼承，只有下列權限。' } else { '這個資料夾會繼承上層的權限；「繼承」的項目要到上層資料夾修改。' }) -Level Hint
    $rows = New-Object System.Collections.Generic.List[object]
    $pick = New-Object System.Collections.Generic.List[object]
    # 直接設定的排前面，才能從 1 開始編號
    foreach ($r in @(@($Rules | Where-Object { -not $_.IsInherited }) + @($Rules | Where-Object { $_.IsInherited }))) {
        $label = Get-AccountLabel -Sid $r.Sid -Identity $r.Identity
        $no = ''
        if (-not $r.IsInherited -and $r.Type -eq 'Allow' -and -not $script:ProtectedSids.ContainsKey($r.Sid)) {
            # 同一個帳戶有好幾筆時使用同一個編號（移除時會一起移除）
            $i = -1
            for ($k = 0; $k -lt $pick.Count; $k++) { if ($pick[$k].Sid -eq $r.Sid) { $i = $k } }
            if ($i -lt 0) { $pick.Add([pscustomobject]@{ Sid = $r.Sid; Label = $label }); $i = $pick.Count - 1 }
            $no = [string]($i + 1)
        }
        $rows.Add([pscustomobject]@{ No = $no; Label = $label; Rights = (ConvertTo-RightsText @($r)); From = $(if ($r.IsInherited) { '繼承' } else { '直接設定' }); Deny = ($r.Type -eq 'Deny') })
    }
    $w1 = 4; $w2 = 4
    foreach ($x in $rows) { $w1 = [Math]::Max($w1, (Get-DisplayWidth $x.Label)); $w2 = [Math]::Max($w2, (Get-DisplayWidth $x.Rights)) }
    $w1 = [Math]::Min($w1, 46); $w2 = [Math]::Min($w2, 50)
    Write-Host ('  ' + (Format-Cell '編號' 5) + (Format-Cell '帳戶' $w1) + '  ' + (Format-Cell '權限' $w2) + '  來源') -ForegroundColor DarkGray
    foreach ($x in $rows) {
        $color = if ($x.Deny) { 'Red' } elseif ($x.From -eq '繼承') { 'DarkGray' } else { 'Gray' }
        Write-Host ('  ' + (Format-Cell $x.No 5) + (Format-Cell $x.Label $w1) + '  ' + (Format-Cell $x.Rights $w2) + '  ' + $x.From) -ForegroundColor $color
    }
    return , $pick.ToArray()
}

function Invoke-PermissionForm {
    <#
        管理選單 [9] 修改資料夾權限：輸入資料夾 → 顯示目前的權限 → 選擇新增 / 變更或移除 →
        輸入帳戶與權限 → 建立預覽 → 確認後執行。
    #>
    Write-Section '修改資料夾權限（NTFS）'
    Write-Status '只修改 NTFS 權限，不會動到「共用權限」、擁有者與繼承設定。' -Level Hint
    $text = Read-Field -Label '資料夾完整路徑（例如 \\fileserver\share\財務部）' -Required
    if (-not $text) { return }
    $folder = Resolve-FolderPath $text
    if ($folder.Error) { Write-Status $folder.Error -Level Error; return }
    $state = Get-FolderAclState -Path $folder.Path
    if ($state.Error) { Write-Status "$($folder.Path)：$($state.Error)" -Level Error; return }
    $pick = @(Show-FolderAclList -Rules $state.Rules -Path $folder.Path -Protected $state.Protected)

    Show-Options @('1|新增或變更權限', '2|移除權限', 'B|返回')
    switch ((Read-Choice '請選擇').ToUpperInvariant()) {
        '1' {
            $acct = Read-Field -Label '群組或使用者（帳號，多個用 ; 分隔）' -Required
            if (-not $acct) { return }
            $right = switch (Read-Choice '權限：[1] 讀取  [2] 修改  [3] 完全控制（直接按 Enter 取消）') { '1' { '讀取' } '2' { '修改' } '3' { '完全控制' } default { '' } }
            if (-not $right) { Write-Status '已取消。' -Level Hint; return }
            $row = [pscustomobject]@{ Source = '手動輸入'; Folder = $folder.Path; Account = $acct; Action = '新增'; Rights = $right }
        }
        '2' {
            if ($pick.Count -eq 0) { Write-Status '沒有可以移除的權限（繼承的權限要到上層資料夾修改）。' -Level Warn; return }
            $ans = Read-Field -Label '要移除誰的權限？輸入上表的編號或帳號，多個用 ; 分隔' -Required
            if (-not $ans) { return }
            $names = foreach ($n in (Split-NameList $ans)) {
                $i = 0
                if ([int]::TryParse($n, [ref]$i) -and $i -ge 1 -and $i -le $pick.Count) { $pick[$i - 1].Sid } else { $n }
            }
            $row = [pscustomobject]@{ Source = '手動輸入'; Folder = $folder.Path; Account = (@($names) -join ';'); Action = '移除'; Rights = '' }
        }
        default { return }
    }
    Write-Status '檢查資料中（只會讀取，不會修改）...' -Level Info
    $plan = New-ChangePlan -PermissionRows @($row)
    [void](Invoke-PlanReview -Plan $plan -Title '修改資料夾權限')
}

function Test-RunningAsAdmin {
    <# 是否以「系統管理員身分」執行（非 Windows 或無法判斷時回傳 $false） #>
    try {
        $id = [System.Security.Principal.WindowsIdentity]::GetCurrent()
        return (New-Object System.Security.Principal.WindowsPrincipal($id)).IsInRole([System.Security.Principal.WindowsBuiltInRole]::Administrator)
    }
    catch { return $false }
}

function Show-OpenFileDialog {
    <#
        開啟 Windows 的「選擇檔案」視窗，回傳選擇的檔案路徑（取消時回傳 $null）。
        以系統管理員身分執行時，Windows 不允許從檔案總管把檔案拖進視窗，用這個視窗就能選檔。
    #>
    param(
        [string]$Title = '選擇檔案',
        [string]$Filter = 'Excel 或 CSV (*.xlsx;*.xlsm;*.csv)|*.xlsx;*.xlsm;*.csv|所有檔案 (*.*)|*.*',
        [string]$InitialDirectory = ''
    )
    $code = {
        param($Title, $Filter, $Dir)
        $ErrorActionPreference = 'Stop'
        Add-Type -AssemblyName System.Windows.Forms
        # 用一個置頂的隱藏視窗當擁有者，選擇檔案視窗才會出現在最上層，不會被主控台蓋住
        $owner = New-Object System.Windows.Forms.Form
        $owner.TopMost = $true
        $dlg = New-Object System.Windows.Forms.OpenFileDialog
        $dlg.Title = $Title
        $dlg.Filter = $Filter
        $dlg.Multiselect = $false
        if ($Dir -and [System.IO.Directory]::Exists($Dir)) { $dlg.InitialDirectory = $Dir }
        try {
            if ($dlg.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { $dlg.FileName }
        }
        finally { $dlg.Dispose(); $owner.Dispose() }
    }
    try {
        # 檔案視窗需要 STA 執行緒；Windows PowerShell 5.1 預設就是，其他情況另開一個 STA 執行環境
        if ([System.Threading.Thread]::CurrentThread.GetApartmentState() -eq [System.Threading.ApartmentState]::STA) {
            return (& $code $Title $Filter $InitialDirectory)
        }
        $rs = [runspacefactory]::CreateRunspace()
        $rs.ApartmentState = [System.Threading.ApartmentState]::STA
        $rs.Open()
        $ps = [powershell]::Create()
        $ps.Runspace = $rs
        [void]$ps.AddScript($code.ToString()).AddArgument($Title).AddArgument($Filter).AddArgument($InitialDirectory)
        try {
            $out = @($ps.Invoke())
            if ($ps.HadErrors -and $ps.Streams.Error.Count -gt 0) { throw $ps.Streams.Error[0].Exception }
            return ($out | Select-Object -First 1)
        }
        finally { $ps.Dispose(); $rs.Dispose() }
    }
    catch {
        Write-Status "無法開啟選擇檔案視窗（$($_.Exception.Message)），請改為輸入或貼上檔案路徑。" -Level Warn
        return $null
    }
}

function Read-FilePath {
    <#
        讀取檔案路徑：可以輸入 / 貼上路徑、拖曳檔案進視窗，或直接按 Enter 開啟「選擇檔案」視窗。
        有預設值時：直接按 Enter 使用預設值，輸入 O 開啟選擇檔案視窗。輸入 B 返回。
    #>
    param([string]$Prompt, [string]$Default = '', [string]$DialogTitle = '選擇檔案',
        [string]$Filter = 'Excel 或 CSV (*.xlsx;*.xlsm;*.csv)|*.xlsx;*.xlsm;*.csv|所有檔案 (*.*)|*.*')
    if (Test-RunningAsAdmin) {
        Write-Status '目前以系統管理員身分執行：Windows 不允許從檔案總管把檔案拖進這個視窗，請用「選擇檔案」視窗，或貼上路徑。' -Level Hint
        Write-Status '（複製路徑：在檔案上按 Shift + 右鍵 >「複製路徑」，再到這裡按右鍵貼上）' -Level Hint
    }
    $hint = if ($Default) { "（直接按 Enter = $Default；輸入 O 開啟選擇檔案視窗；輸入 B 返回）" } else { '（直接按 Enter 開啟選擇檔案視窗；輸入 B 返回）' }
    $p = (Read-Choice "$Prompt$hint").Trim().Trim('"').Trim("'")
    if ($p -match '^(b|q)$') { return $null }
    if (-not $p -and $Default) { $p = $Default }
    elseif (-not $p -or $p -ieq 'o') {
        Write-Status '開啟選擇檔案視窗中...（如果沒有看到，請看看工作列，視窗可能在其他視窗後面）' -Level Hint
        $start = if ($Default) { Split-Path -Path $Default -Parent } else { [Environment]::GetFolderPath('Desktop') }
        $p = Show-OpenFileDialog -Title $DialogTitle -Filter $Filter -InitialDirectory $start
        if (-not $p) { Write-Status '沒有選擇檔案。' -Level Hint; return $null }
        Write-Status "已選擇：$p" -Level Info
    }
    if (-not (Test-Path -LiteralPath $p)) { Write-Status "找不到檔案：$p" -Level Error; return $null }
    return $p
}

function Invoke-ImportMenu {
    <#
        管理選單 [6] 從 Excel / CSV 批次匯入：
        選擇檔案 → 依工作表名稱判斷資料種類並轉換欄位 → 需要時詢問預設 OU 與初始密碼 →
        建立預覽（只查詢 AD）→ 確認後輸入 YES 執行。
    #>
    Write-Section '從 Excel / CSV 批次匯入'
    Write-Status 'Excel 可包含「群組」「使用者」「群組成員」「移除成員」「搬移」「資料夾權限」工作表（可用 [7] 產生範本）；CSV 一次一種資料。' -Level Hint
    $path = Read-FilePath -Prompt '請輸入或貼上檔案路徑（.xlsx / .csv，也可以拖曳檔案進來）' -DialogTitle '選擇要匯入的 Excel 或 CSV'
    if (-not $path) { return }
    try { $book = Import-Spreadsheet -Path $path }
    catch { Write-Status "讀取失敗：$($_.Exception.Message)" -Level Error; return }

    $data = @{ Group = @(); User = @(); AddMember = @(); RemoveMember = @(); Move = @(); Permission = @() }
    $fieldKind = @{ Group = 'Group'; User = 'User'; AddMember = 'Membership'; RemoveMember = 'Membership'; Move = 'Move'; Permission = 'Permission' }
    $kindText = @{ Group = '新增群組'; User = '新增使用者'; AddMember = '加入成員'; RemoveMember = '移除成員'; Move = '搬移物件'; Permission = '資料夾權限' }
    foreach ($sheet in $book.Keys) {
        $rows = @($book[$sheet])
        $kind = Get-SheetKind $sheet
        if ($sheet -eq 'CSV') {
            $c = Read-Choice 'CSV 的內容是：[1] 群組  [2] 使用者  [3] 加入成員  [4] 移除成員  [5] 搬移物件  [6] 資料夾權限'
            $kind = switch ($c) { '1' { 'Group' } '2' { 'User' } '3' { 'AddMember' } '4' { 'RemoveMember' } '5' { 'Move' } '6' { 'Permission' } default { $null } }
            if (-not $kind) { Write-Status '已取消。' -Level Hint; return }
        }
        if (-not $kind) {
            if ($rows.Count -gt 0) { Write-Status "工作表「$sheet」不是匯入用的工作表，略過。" -Level Hint }
            continue
        }
        if ($rows.Count -eq 0) { continue }
        $conv = ConvertTo-FieldRows -Rows $rows -Kind $fieldKind[$kind] -SheetName $sheet
        $data[$kind] = @($data[$kind]) + @($conv.Rows)
        Write-Status "工作表「$sheet」：$($rows.Count) 列（$($kindText[$kind])）" -Level Info
        if ($conv.Unknown.Count -gt 0) { Write-Status "工作表「$sheet」有無法辨識的欄位，會被忽略：$($conv.Unknown -join '、')" -Level Warn }
    }
    $total = $data.Group.Count + $data.User.Count + $data.AddMember.Count + $data.RemoveMember.Count + $data.Move.Count + $data.Permission.Count
    if ($total -eq 0) { Write-Status '檔案中沒有可以匯入的資料。' -Level Warn; return }

    $defaultOU = ''
    $needOU = @(@($data.Group) + @($data.User) | Where-Object { -not $_.Path }).Count
    if ($needOU -gt 0) {
        $defaultOU = (Read-Choice "有 $needOU 列沒有填 OU，要使用哪個預設 OU？（例如 台北/財務部/帳號，或完整的 DN；直接按 Enter 表示不指定，這些列會顯示錯誤）").Trim('"')
    }
    $pw = $null
    if ($data.User.Count -gt 0) {
        $pw = Read-InitialPassword
        if (-not $pw) { Write-Status '沒有輸入初始密碼，已取消。' -Level Hint; return }
    }
    Write-Status '檢查資料中（只會查詢，不會修改）...' -Level Info
    try {
        $plan = New-ChangePlan -GroupRows $data.Group -UserRows $data.User -AddMemberRows $data.AddMember -RemoveMemberRows $data.RemoveMember -MoveRows $data.Move -PermissionRows $data.Permission -Password $pw -DefaultOU $defaultOU
    }
    catch { Write-Status "建立預覽失敗：$($_.Exception.Message)" -Level Error; return }
    [void](Invoke-PlanReview -Plan $plan -Password $pw -Title "批次匯入：$(Split-Path $path -Leaf)")
}

function Invoke-TemplateMenu {
    <#
        管理選單 [7] 產生 Excel 範本：詢問存放位置（可輸入檔名或資料夾），已存在時先詢問是否覆蓋。
    #>
    $def = Join-Path (Get-DefaultExportFolder) 'AD匯入範本.xlsx'
    $p = (Read-Choice "範本要存到哪裡？（直接按 Enter = $def）").Trim('"')
    if (-not $p) { $p = $def }
    if (Test-Path -LiteralPath $p -PathType Container) { $p = Join-Path $p 'AD匯入範本.xlsx' }   # 輸入的是資料夾
    elseif ([System.IO.Path]::GetExtension($p) -ne '.xlsx') { $p += '.xlsx' }
    if ((Test-Path -LiteralPath $p) -and -not (Read-YesNo -Prompt "檔案已存在，要覆蓋嗎？" -Default $false)) { return }
    try {
        $f = New-ImportTemplate -Path $p
        Write-Status "已產生範本：$f" -Level Ok
        Write-Status '在各工作表從第 2 列開始填資料；各欄位的填法請看「說明」工作表。' -Level Hint
    }
    catch { Write-Status "產生範本失敗：$($_.Exception.Message)" -Level Error }
}

function Invoke-UndoMenu {
    <#
        管理選單 [8] 用還原清單復原：選擇還原清單 → 建立復原預覽 → 確認後執行。
    #>
    Write-Section '用還原清單復原'
    Write-Status '還原清單是每次執行後自動產生的 CSV（檔名：還原清單_日期時間.csv）。' -Level Hint
    Write-Status '修改資料夾權限時中途當機、沒有產生還原清單的話，可以改選「權限備份_日期時間.csv」。' -Level Hint
    $path = Read-FilePath -Prompt '請輸入還原清單路徑' -Default $script:Mgmt.LastUndoPath -DialogTitle '選擇還原清單' -Filter '還原清單與權限備份|還原清單_*.csv;權限備份_*.csv|CSV (*.csv)|*.csv|所有檔案 (*.*)|*.*'
    if (-not $path) { return }
    try { $plan = New-UndoPlan -Path $path }
    catch { Write-Status "讀取還原清單失敗：$($_.Exception.Message)" -Level Error; return }
    if ($plan.Count -eq 0) { Write-Status '還原清單是空的。' -Level Warn; return }
    [void](Invoke-PlanReview -Plan $plan -Title '復原變更')
}

function Show-ManagementMenu {
    <#
        顯示管理功能的選單（[1]～[9]）。
    #>
    Write-Section '管理（會修改 AD 與資料夾權限；每個動作都會先預覽，輸入 YES 才執行）'
    $items = @(
        [pscustomobject]@{ Key = '1'; Label = '新增群組'; Hint = '單筆輸入' }
        [pscustomobject]@{ Key = '2'; Label = '新增使用者'; Hint = '單筆輸入' }
        [pscustomobject]@{ Key = '3'; Label = '加入成員到群組'; Hint = '使用者、群組或電腦' }
        [pscustomobject]@{ Key = '4'; Label = '從群組移除成員'; Hint = '從目前成員中挑選' }
        [pscustomobject]@{ Key = '5'; Label = '搬移物件到其他 OU'; Hint = '使用者、群組、電腦；自動查出目前位置' }
        [pscustomobject]@{ Key = '6'; Label = '從 Excel 批次匯入'; Hint = '群組、使用者、加入 / 移除成員、搬移、資料夾權限（.xlsx / .csv）' }
        [pscustomobject]@{ Key = '7'; Label = '產生 Excel 範本'; Hint = '空白範本，含各欄位的填法說明' }
        [pscustomobject]@{ Key = '8'; Label = '用還原清單復原'; Hint = '復原先前執行的變更' }
        [pscustomobject]@{ Key = '9'; Label = '修改資料夾權限'; Hint = '新增、變更、移除群組或使用者的 NTFS 權限' }
        [pscustomobject]@{ Key = 'Q'; Label = '返回上一層'; Hint = '' }
    )
    foreach ($it in $items) {
        Write-Host '  [' -NoNewline
        Write-Host $it.Key -NoNewline -ForegroundColor Yellow
        Write-Host ('] ' + (Format-Cell $it.Label 20)) -NoNewline
        Write-Host $it.Hint -ForegroundColor DarkGray
    }
}

function Start-ADManagement {
    <#
    .SYNOPSIS
        互動式管理選單（會修改 AD 與資料夾權限）。所有動作都先預覽，確認後輸入 YES 才執行。
    #>
    [CmdletBinding()]
    param()
    if (-not (Test-ADModuleAvailable)) { return }
    Write-Host ''
    Write-Status '注意：管理功能會修改 AD 與資料夾權限，需要有對應的權限（建立物件、修改群組成員、搬移物件、變更資料夾權限）。' -Level Warn
    while ($true) {
        Show-ManagementMenu
        $c = (Read-Choice '請選擇').ToUpperInvariant()
        try {
            switch ($c) {
                '1' { Invoke-NewGroupForm }
                '2' { Invoke-NewUserForm }
                '3' { Invoke-AddMemberForm }
                '4' { Invoke-RemoveMemberForm }
                '5' { Invoke-MoveForm }
                '6' { Invoke-ImportMenu }
                '7' { Invoke-TemplateMenu }
                '8' { Invoke-UndoMenu }
                '9' { Invoke-PermissionForm }
                'Q' { return }
                default { Write-Status '請輸入選單上的代號。' -Level Warn }
            }
        }
        catch { Write-Status "發生錯誤：$($_.Exception.Message)" -Level Error }
    }
}

function Start-ADTool {
    <#
    .SYNOPSIS
        最上層選單：[1] 查詢（唯讀）  [2] 管理（會修改 AD 與資料夾權限）。
    #>
    [CmdletBinding()]
    param([string]$Path)
    $bar = '=' * 52
    Write-Host ''
    Write-Host "  $bar" -ForegroundColor Cyan
    Write-Host "    AD 權限查詢與管理工具　$(Get-ADToolVersion)" -ForegroundColor Cyan
    Write-Host "  $bar" -ForegroundColor Cyan
    Write-Host '    查詢功能唯讀；管理功能會修改 AD 與資料夾權限，執行前一律先預覽' -ForegroundColor DarkGray
    if (-not (Test-ADModuleAvailable)) { return }
    if ($Path -and (Start-ADPermissionQuery -Path $Path -Embedded) -eq 'quit') { return }
    while ($true) {
        Write-Section '請選擇功能'
        $top = @(
            [pscustomobject]@{ Key = '1'; Label = '查詢（唯讀）'; Hint = '路徑權限、群組成員、使用者 / 電腦資訊、比較群組...' }
            [pscustomobject]@{ Key = '2'; Label = '管理（會修改 AD）'; Hint = '新增群組 / 使用者、加入 / 移除成員、搬移 OU、資料夾權限、Excel 匯入' }
            [pscustomobject]@{ Key = 'Q'; Label = '離開'; Hint = '' }
        )
        foreach ($it in $top) {
            Write-Host '  [' -NoNewline
            Write-Host $it.Key -NoNewline -ForegroundColor Yellow
            Write-Host ('] ' + (Format-Cell $it.Label 20)) -NoNewline
            Write-Host $it.Hint -ForegroundColor DarkGray
        }
        $c = (Read-Choice '請選擇').ToUpperInvariant()
        switch ($c) {
            '1' { if ((Start-ADPermissionQuery -Embedded) -eq 'quit') { return } }
            '2' { Start-ADManagement }
            'Q' { return }
            default { Write-Status '請輸入選單上的代號。' -Level Warn }
        }
    }
}

# 匯出給外部使用的函式（Invoke-ADChangePlan / Invoke-ADChangeItem 刻意不匯出：只能透過預覽畫面確認後執行）
Export-ModuleMember -Function Start-ADTool, Start-ADManagement, New-ChangePlan, New-UndoPlan, Invoke-PlanReview,
Import-Spreadsheet, New-ImportTemplate, ConvertTo-FieldRows
