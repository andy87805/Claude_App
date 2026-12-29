# 測試共用：建立「假的」AD cmdlet 與 ACL，讓測試不需要真的連到 AD。
# 這些只是空殼函式，實際行為由各測試中的 Mock 決定。

$adStubs = 'Get-ADObject', 'Get-ADUser', 'Get-ADGroup', 'Get-ADGroupMember', 'Get-ADComputer', 'Get-ADDomain', 'Get-ADDefaultDomainPasswordPolicy',
'New-ADGroup', 'New-ADUser', 'Add-ADGroupMember', 'Remove-ADGroupMember', 'Remove-ADUser', 'Remove-ADGroup', 'Move-ADObject'
$adParams = 'Identity', 'Filter', 'Properties', 'Server', 'ResultSetSize', 'SearchBase', 'SearchScope', 'Members', 'Name', 'SamAccountName', 'Path',
'GroupScope', 'GroupCategory', 'DisplayName', 'Description', 'OtherAttributes', 'PassThru', 'AccountPassword', 'ChangePasswordAtLogon', 'Enabled',
'UserPrincipalName', 'GivenName', 'Surname', 'EmailAddress', 'Department', 'Title', 'Company', 'Office', 'OfficePhone', 'MobilePhone', 'EmployeeID',
'Manager', 'AccountExpirationDate', 'TargetPath'
foreach ($name in $adStubs) {
    if (-not (Get-Command -Name $name -ErrorAction SilentlyContinue)) {
        $plist = ($adParams | ForEach-Object { "`$$_" }) -join ', '
        $sb = [scriptblock]::Create(@"
function global:$name {
    [CmdletBinding(SupportsShouldProcess)]
    param($plist)
    throw '$name 尚未被 Mock'
}
"@)
        . $sb
    }
}
if (-not (Get-Command -Name Get-Acl -ErrorAction SilentlyContinue)) {
    function global:Get-Acl {
        [CmdletBinding()]
        param($Path, $LiteralPath)
        throw 'Get-Acl 尚未被 Mock'
    }
}
if (-not (Get-Command -Name Out-GridView -ErrorAction SilentlyContinue)) {
    function global:Out-GridView {
        [CmdletBinding()]
        param([Parameter(ValueFromPipeline)]$InputObject, $Title, $OutputMode, [switch]$PassThru)
        begin { } process { } end { }
    }
}

$global:DomainSid = 'S-1-5-21-1000-2000-3000'

function New-TestRule {
    param(
        [string]$Name, [string]$Sid, [long]$Rights,
        [string]$Type = 'Allow', [bool]$Inherited = $false, [int]$IF = 3, [int]$PF = 0
    )
    [pscustomobject]@{ Name = $Name; Sid = $Sid; Rights = $Rights; Type = $Type; Inherited = $Inherited; IF = $IF; PF = $PF }
}

function New-FakeAcl {
    # 模擬 Get-Acl 回傳的物件：Access 屬性（帳戶名稱）＋ GetAccessRules()（SID）
    param([object[]]$Rules, [string]$Owner = 'BUILTIN\Administrators', [bool]$Protected = $false)
    $nameRules = @(foreach ($r in $Rules) {
            [pscustomobject]@{
                IdentityReference = $r.Name; FileSystemRights = $r.Rights; AccessControlType = $r.Type
                IsInherited = $r.Inherited; InheritanceFlags = $r.IF; PropagationFlags = $r.PF
            }
        })
    $sidRules = @(foreach ($r in $Rules) {
            [pscustomobject]@{
                IdentityReference = $r.Sid; FileSystemRights = $r.Rights; AccessControlType = $r.Type
                IsInherited = $r.Inherited; InheritanceFlags = $r.IF; PropagationFlags = $r.PF
            }
        })
    $acl = [pscustomobject]@{ Owner = $Owner; AreAccessRulesProtected = $Protected; Access = $nameRules; _SidRules = $sidRules }
    $acl | Add-Member -MemberType ScriptMethod -Name GetAccessRules -Value { param($a, $b, $t) $this._SidRules }
    return $acl
}

function New-FakeADObject {
    param([string]$Class, [string]$Sam, [string]$Name, [string]$Dn, [string]$Sid, [string]$DisplayName = '')
    [pscustomobject]@{
        # PowerShell 屬性名稱不分大小寫，$o.SamAccountName 與 $o.sAMAccountName 指向同一個屬性
        objectClass = @('top', $Class); sAMAccountName = $Sam; name = $Name
        distinguishedName = $Dn; objectSid = $Sid; SID = $Sid
        displayName = $DisplayName; description = ''; objectGUID = [guid]::NewGuid().ToString(); ProtectedFromAccidentalDeletion = $false
    }
}

# ---- 假的 AD 資料 ----
$global:FakeAD = @{}
function Add-FakeAD { param($o) $global:FakeAD[$o.distinguishedName] = $o }

$ou = 'OU=Groups,DC=corp,DC=local'
$uou = 'OU=Users,DC=corp,DC=local'
Add-FakeAD (New-FakeADObject group 'Finance-RW' 'Finance-RW' "CN=Finance-RW,$ou" "$($global:DomainSid)-1101")
Add-FakeAD (New-FakeADObject group 'Finance-RO' 'Finance-RO' "CN=Finance-RO,$ou" "$($global:DomainSid)-1102")
Add-FakeAD (New-FakeADObject group 'Interns' 'Interns' "CN=Interns,$ou" "$($global:DomainSid)-1103")
Add-FakeAD (New-FakeADObject group 'Finance-Managers' 'Finance-Managers' "CN=Finance-Managers,$ou" "$($global:DomainSid)-1104")
Add-FakeAD (New-FakeADObject user 'alice' 'Alice Wang' "CN=Alice Wang,$uou" "$($global:DomainSid)-1201" '王小美')
Add-FakeAD (New-FakeADObject user 'bob' 'Bob Lin' "CN=Bob Lin,$uou" "$($global:DomainSid)-1202" '林大明')
Add-FakeAD (New-FakeADObject user 'carol' 'Carol Chen' "CN=Carol Chen,$uou" "$($global:DomainSid)-1203" '陳怡君')
Add-FakeAD (New-FakeADObject user 'dave' 'Dave Wu' "CN=Dave Wu,$uou" "$($global:DomainSid)-1204" '吳志豪')
Add-FakeAD (New-FakeADObject user 'jdoe' 'John Doe' "CN=John Doe,$uou" "$($global:DomainSid)-1205" '杜約翰')
Add-FakeAD (New-FakeADObject group 'VPN-Users' 'VPN-Users' "CN=VPN-Users,$ou" "$($global:DomainSid)-1105")
Add-FakeAD (New-FakeADObject group 'Domain Users' 'Domain Users' 'CN=Domain Users,CN=Users,DC=corp,DC=local' "$($global:DomainSid)-513")
Add-FakeAD (New-FakeADObject group 'Domain Computers' 'Domain Computers' 'CN=Domain Computers,CN=Users,DC=corp,DC=local' "$($global:DomainSid)-515")
Add-FakeAD (New-FakeADObject group 'Domain Controllers' 'Domain Controllers' 'CN=Domain Controllers,CN=Users,DC=corp,DC=local' "$($global:DomainSid)-516")
Add-FakeAD (New-FakeADObject computer 'PC01$' 'PC01' "CN=PC01,OU=Computers,DC=corp,DC=local" "$($global:DomainSid)-2001")
Add-FakeAD (New-FakeADObject computer 'PC02$' 'PC02' "CN=PC02,OU=Computers,DC=corp,DC=local" "$($global:DomainSid)-2002")
Add-FakeAD (New-FakeADObject computer 'DC01$' 'DC01' "CN=DC01,OU=Domain Controllers,DC=corp,DC=local" "$($global:DomainSid)-1000")

$global:GroupMembers = @{
    "CN=Finance-RW,$ou"       = @("CN=Alice Wang,$uou", "CN=Bob Lin,$uou", "CN=Finance-Managers,$ou")
    "CN=Finance-Managers,$ou" = @("CN=Carol Chen,$uou", "CN=Alice Wang,$uou", "CN=Finance-RW,$ou")   # 含循環
    "CN=Finance-RO,$ou"       = @("CN=Dave Wu,$uou", "CN=PC01,OU=Computers,DC=corp,DC=local")
    "CN=Interns,$ou"          = @()
    "CN=VPN-Users,$ou"        = @("CN=Alice Wang,$uou")
}
$global:ComputerDetails = @{
    'PC01' = @{ OperatingSystem = 'Windows 11 企業版'; Enabled = $true; LastLogonDate = (Get-Date).AddDays(-2); IPv4Address = '10.0.0.11'; Description = '財務部 王小美'; Primary = 'CN=Domain Computers,CN=Users,DC=corp,DC=local' }
    'PC02' = @{ OperatingSystem = 'Windows 10 專業版'; Enabled = $false; LastLogonDate = (Get-Date).AddDays(-300); IPv4Address = $null; Description = '已報廢'; Primary = 'CN=Domain Computers,CN=Users,DC=corp,DC=local' }
    'DC01' = @{ OperatingSystem = 'Windows Server 2022'; Enabled = $true; LastLogonDate = (Get-Date).AddDays(-1); IPv4Address = '10.0.0.1'; Description = ''; Primary = 'CN=Domain Controllers,CN=Users,DC=corp,DC=local' }
}

$global:TestNow = Get-Date
$global:UserDetails = @{
    'alice' = @{ Department = '財務部'; Title = '專員'; mail = 'alice@corp.local'; telephoneNumber = '#101'; Enabled = $true; LockedOut = $false; PasswordExpired = $false; LastLogonDate = $global:TestNow.AddDays(-1); Groups = @('Finance-RW', 'Finance-Managers', 'VPN-Users'); Manager = "CN=Carol Chen,$uou" }
    'bob'   = @{ Department = '財務部'; Title = '組長'; mail = 'bob@corp.local'; telephoneNumber = '#102'; Enabled = $true; LockedOut = $true; PasswordExpired = $true; LastLogonDate = $global:TestNow.AddDays(-3); Groups = @('Finance-RW') }
    'carol' = @{ Department = '會計部'; Title = '經理'; mail = 'carol@corp.local'; telephoneNumber = '#103'; Enabled = $true; LockedOut = $false; PasswordExpired = $false; LastLogonDate = $global:TestNow.AddDays(-200); Groups = @('Finance-Managers', 'Finance-RW') }
    'dave'  = @{ Department = '稽核室'; Title = '稽核'; mail = 'dave@corp.local'; telephoneNumber = '#104'; Enabled = $false; LockedOut = $false; PasswordExpired = $false; LastLogonDate = $global:TestNow.AddDays(-400); Groups = @('Finance-RO') }
    'jdoe'  = @{ Department = '資訊部'; Title = '工程師'; mail = 'jdoe@corp.local'; telephoneNumber = '#105'; Enabled = $true; LockedOut = $false; PasswordExpired = $false; LastLogonDate = $null; Groups = @('Interns') }
}

function Find-FakeAD {
    param([string]$Key)
    if ($global:FakeAD.ContainsKey($Key)) { return $global:FakeAD[$Key] }
    foreach ($o in $global:FakeAD.Values) { if ($o.sAMAccountName -eq $Key -or $o.objectSid -eq $Key) { return $o } }
    return $null
}

function Get-FakeADUser {
    param([string]$Identity)
    $o = Find-FakeAD $Identity
    if (-not $o -or @($o.objectClass)[-1] -ne 'user') { throw "Cannot find an object with identity: '$Identity'" }
    $d = $global:UserDetails[$o.sAMAccountName]
    $groupSids = @(foreach ($g in $d.Groups) { (Find-FakeAD $g).objectSid }) + "$($global:DomainSid)-513"
    [pscustomobject]@{
        Name = $o.name; SamAccountName = $o.sAMAccountName; DisplayName = $o.displayName; DistinguishedName = $o.distinguishedName
        SID = $o.objectSid; Department = $d.Department; Title = $d.Title; mail = $d.mail; telephoneNumber = $d.telephoneNumber; Office = ''
        Enabled = $d.Enabled; LockedOut = $d.LockedOut; PasswordExpired = $d.PasswordExpired; PasswordNeverExpires = $false
        PasswordLastSet = $global:TestNow.AddDays(-30); LastLogonDate = $d.LastLogonDate; tokenGroups = $groupSids
        UserPrincipalName = "$($o.sAMAccountName)@corp.local"; EmployeeID = ''; Company = '範例公司'; mobile = ''
        Manager = $d.Manager; AccountExpirationDate = $null; whenCreated = $global:TestNow.AddDays(-700); Description = ''
        MemberOf = @(Get-FakeMemberOf $o.distinguishedName); PrimaryGroup = 'CN=Domain Users,CN=Users,DC=corp,DC=local'
    }
}

function Get-FakeMemberOf {
    # 反查：哪些群組的成員包含這個 DN（模擬 memberOf 屬性）
    param([string]$Dn)
    @(foreach ($g in $global:GroupMembers.Keys) { if (@($global:GroupMembers[$g]) -contains $Dn) { $g } })
}

function Get-FakeADGroup {
    param([string]$Identity)
    $o = Find-FakeAD $Identity
    if (-not $o -or @($o.objectClass)[-1] -ne 'group') { throw "Cannot find an object with identity: '$Identity'" }
    [pscustomobject]@{
        Name = $o.name; SamAccountName = $o.sAMAccountName; DistinguishedName = $o.distinguishedName; SID = $o.objectSid
        GroupCategory = if ($o.name -eq 'VPN-Users') { 'Distribution' } else { 'Security' }
        GroupScope = if ($o.name -eq 'Domain Users') { 'Global' } else { 'DomainLocal' }
        Description = "$($o.name) 的描述"
        member = @($global:GroupMembers[$o.distinguishedName]); MemberOf = @(Get-FakeMemberOf $o.distinguishedName)
    }
}

function Get-FakeADComputer {
    param([string]$Identity)
    $o = Find-FakeAD $Identity
    if (-not $o) { $o = Find-FakeAD "$Identity`$" }
    if (-not $o -or @($o.objectClass)[-1] -ne 'computer') { throw "Cannot find an object with identity: '$Identity'" }
    $d = $global:ComputerDetails[$o.name]
    [pscustomobject]@{
        Name = $o.name; SamAccountName = $o.sAMAccountName; DistinguishedName = $o.distinguishedName; SID = $o.objectSid
        DNSHostName = "$($o.name).corp.local".ToLower(); OperatingSystem = $d.OperatingSystem; OperatingSystemVersion = '10.0'
        IPv4Address = $d.IPv4Address; LastLogonDate = $d.LastLogonDate; Enabled = $d.Enabled; Description = $d.Description
        whenCreated = $global:TestNow.AddDays(-500); PasswordLastSet = $global:TestNow.AddDays(-10); ManagedBy = $null; Location = ''
        MemberOf = @(Get-FakeMemberOf $o.distinguishedName); PrimaryGroup = $d.Primary
    }
}

function Search-FakeAD {
    # 模擬 -Filter "... -like '*關鍵字*' ..."：取出關鍵字，比對該類別物件的常用欄位
    param([string]$Class, [string]$Filter)
    if ($Filter -notmatch "-like '\*((?:[^']|'')*)\*'") { return @() }
    $kw = $Matches[1] -replace "''", "'"
    foreach ($o in @($global:FakeAD.Values | Sort-Object name)) {
        if (@($o.objectClass)[-1] -ne $Class) { continue }
        $detail = switch ($Class) {
            'user'     { Get-FakeADUser $o.distinguishedName }
            'group'    { Get-FakeADGroup $o.distinguishedName }
            'computer' { Get-FakeADComputer $o.distinguishedName }
        }
        $text = @($detail.SamAccountName, $detail.Name, $detail.DisplayName, $detail.mail, $detail.Department, $detail.Title, $detail.Description, $detail.DNSHostName) -join '|'
        if ($text.IndexOf($kw, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) { $detail }
    }
}

# 標準測試路徑的 ACL
$global:FinanceRules = @(
    New-TestRule 'BUILTIN\Administrators' 'S-1-5-32-544' 2032127 -Inherited $true
    New-TestRule 'NT AUTHORITY\SYSTEM' 'S-1-5-18' 2032127 -Inherited $true
    New-TestRule 'CREATOR OWNER' 'S-1-3-0' 268435456 -Inherited $true -PF 2
    New-TestRule 'CORP\Finance-RW' "$($global:DomainSid)-1101" 1245631
    New-TestRule 'CORP\Finance-RO' "$($global:DomainSid)-1102" 1179817
    New-TestRule 'CORP\jdoe' "$($global:DomainSid)-1205" 1179785 -IF 0
    New-TestRule "$($global:DomainSid)-9999" "$($global:DomainSid)-9999" 1245631
    New-TestRule 'CORP\Interns' "$($global:DomainSid)-1103" 278 -Type Deny
    New-TestRule 'FS01\jdoe' 'S-1-5-21-7-8-9-1001' 1179817
)

# 存在的 OU / 容器（管理功能檢查 OU 用）
$global:FakeOUs = @('OU=Groups,DC=corp,DC=local', 'OU=Users,DC=corp,DC=local', 'OU=Computers,DC=corp,DC=local', 'CN=Users,DC=corp,DC=local',
    'CN=Builtin,DC=corp,DC=local',                                  # 內建容器（不是 OU）
    'OU=台北,DC=corp,DC=local', 'OU=財務部,OU=台北,DC=corp,DC=local', 'OU=帳號,OU=財務部,OU=台北,DC=corp,DC=local',
    'OU=R&D\, Lab,OU=台北,DC=corp,DC=local',                        # 名稱中有逗號
    'OU=業務部,OU=台北,DC=corp,DC=local')

function Get-FakeADObjectForMgmt {
    # 模擬 Get-ADObject：-Identity（DN / GUID / OU）、-Filter "sAMAccountName -eq"、-Filter "Name -eq" + SearchBase
    param($Identity, $Filter, $SearchBase)
    if ($Identity) {
        $id = [string]$Identity
        if ($global:FakeOUs -contains $id) { return [pscustomobject]@{ DistinguishedName = $id; objectClass = @('top', 'organizationalUnit') } }
        foreach ($o in $global:FakeAD.Values) {
            if ($o.objectGUID -eq $id -or $o.distinguishedName -eq $id) {
                return [pscustomobject]@{ sAMAccountName = $o.sAMAccountName; objectClass = $o.objectClass; objectGUID = $o.objectGUID; name = $o.name
                    distinguishedName = $o.distinguishedName; member = @($global:GroupMembers[$o.distinguishedName])
                    ProtectedFromAccidentalDeletion = $o.ProtectedFromAccidentalDeletion }
            }
        }
        throw "Cannot find an object with identity: '$id'"
    }
    if ($Filter -match "objectSid -eq '([^']+)'") { return (Find-FakeAD $Matches[1]) }
    if ($Filter -match "sAMAccountName -eq '((?:[^']|'')*)'") {
        $sam = $Matches[1] -replace "''", "'"
        foreach ($o in $global:FakeAD.Values) { if ($o.sAMAccountName -eq $sam) { return $o } }
        return
    }
    if ($Filter -match "Name -eq '((?:[^']|'')*)'") {
        $n = $Matches[1] -replace "''", "'"
        if ($SearchBase) {
            foreach ($o in $global:FakeAD.Values) { if ($o.name -eq $n -and $o.distinguishedName -eq "CN=$n,$SearchBase") { return $o } }
            return
        }
        foreach ($o in @($global:FakeAD.Values | Sort-Object distinguishedName)) { if ($o.name -eq $n) { $o } }
        return
    }
}

# ---- 假的資料夾權限（管理功能的「資料夾權限」測試用）----
# $global:FakeFolders：資料夾路徑（小寫）→ @{ Protected; Rules }，Rules 用 New-TestRule 建立
$global:FakeFolders = @{}
$global:FakeAccountNames = @{
    'S-1-5-32-544' = 'BUILTIN\Administrators'; 'S-1-5-18' = 'NT AUTHORITY\SYSTEM'; 'S-1-3-0' = 'CREATOR OWNER'; 'S-1-5-21-7-8-9-1001' = 'FS01\jdoe'
}
function Add-FakeFolder {
    param([string]$Path, [object[]]$Rules, [bool]$Protected = $false)
    $global:FakeFolders[$Path.ToLowerInvariant()] = @{ Protected = $Protected; Rules = @($Rules) }
}

function New-FakeSecurity {
    # 模擬 Windows 的 DirectorySecurity：只實作工具用到的屬性與方法，修改只發生在這個物件上，要「寫入」才會影響 FakeFolders
    param([string]$Path)
    $f = $global:FakeFolders[$Path.ToLowerInvariant()]
    if (-not $f) { throw "找不到路徑：$Path" }
    $list = New-Object System.Collections.Generic.List[object]
    foreach ($r in $f.Rules) { $list.Add($r) }
    $o = [pscustomobject]@{ AreAccessRulesProtected = $f.Protected; AreAccessRulesCanonical = $true; _List = $list }
    $o | Add-Member ScriptMethod GetAccessRules { param($a, $b, $t)
        foreach ($r in $this._List) {
            [pscustomobject]@{ IdentityReference = $r.Sid; FileSystemRights = $r.Rights; AccessControlType = $r.Type; IsInherited = $r.Inherited; InheritanceFlags = $r.IF; PropagationFlags = $r.PF }
        } }
    $o | Add-Member ScriptMethod GetSecurityDescriptorSddlForm { param($s) 'D:(FAKE-SDDL)' }
    $o | Add-Member ScriptMethod AccessRuleFactory { param($sid, $mask, $inh, $if, $pf, $type) New-TestRule '' ([string]$sid) ([long]$mask) -Type $type -IF $if -PF $pf }
    $o | Add-Member ScriptMethod AddAccessRule { param($x) $this._List.Add($x) }
    $o | Add-Member ScriptMethod RemoveAccessRuleSpecific { param($x)
        for ($i = $this._List.Count - 1; $i -ge 0; $i--) {
            $r = $this._List[$i]
            if (-not $r.Inherited -and $r.Sid -eq $x.Sid -and $r.Rights -eq $x.Rights -and $r.Type -eq $x.Type -and $r.IF -eq $x.IF -and $r.PF -eq $x.PF) { $this._List.RemoveAt($i) }
        } }
    return $o
}

function Save-FakeSecurity {
    param([string]$Path, $Security)
    $global:FakeFolders[$Path.ToLowerInvariant()].Rules = $Security._List.ToArray()
}

function Get-FakeFolderText {
    # 資料夾上直接設定的權限，例如 Finance-RO=1179817；給測試比對用
    param([string]$Path)
    @(foreach ($r in $global:FakeFolders[$Path.ToLowerInvariant()].Rules) {
            if ($r.Inherited) { continue }
            $ad = Find-FakeAD $r.Sid
            "$(if ($ad) { $ad.sAMAccountName } else { $r.Sid })=$(if ($r.Type -eq 'Deny') { '-' })$($r.Rights)$(if ($r.IF -ne 3) { "/$($r.IF)" })"
        }) | Sort-Object
}
