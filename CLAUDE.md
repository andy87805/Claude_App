# 給修改這個工具的人（包含 Claude）的規則

這個分支是「AD 權限查詢與管理工具」，以**版本資料夾**管理，每個資料夾都是完整可執行的版本。

版本號規則：
- **有動到功能**（新增或改變功能）→ 下一個主版本：`v2`、`v3`…
- **小改動**（排版、文字、錯誤修正）→ 次版本：`v1.1`、`v1.2`…（主版本進位後從 `v2.1` 重新開始）

## 修改程式時一律遵守

1. **不要修改既有的版本資料夾。** 先把最新版本整個複製成下一個版本（例如 `v1.1/` → `v1.2/` 或 `v2/`），只在新資料夾中修改。
   例外：使用者明確指定「直接改某個版本」時，照使用者的指示。
2. 更新新版本中的版本號：
   - `ADPermissionQuery.psm1` 的 `$script:ToolVersion = 'vN'`
   - `ADPermissionQuery.psm1`、`ADManagement.psm1`、`Start-ADPermissionQuery.ps1` 開頭註解中的「版本：vN」
   - 新版本資料夾內 `README.md` 的標題（`— vN`）與第一段說明
3. 更新最上層 `README.md`：「目前版本」的連結，以及「版本紀錄」表格（新增一列：版本、日期、修改內容）。
4. 程式註解使用**繁體中文**，每個函式開頭說明：做什麼、傳入什麼、回傳什麼。
   例外：`AD工具.cmd` 必須維持**純 ASCII**（cmd.exe 無法穩定讀取 UTF-8），它的中文說明寫在該版本的 README「程式結構」中。
5. 所有 `.ps1`、`.psm1`（含測試檔）必須是 **UTF-8 with BOM**（Windows PowerShell 5.1 才能正確讀取中文）。
6. 修改後在新版本資料夾中執行全部測試，必須全部通過（`tests/Version.Tests.ps1` 會檢查第 2、3 點的版本號是否都改好）：
   `Invoke-Pester -Path .\vN\tests -Output Detailed`
7. 安全規則（測試會檢查）：
   - 查詢模組只能使用查詢類指令（`tests/ReadOnly.Tests.ps1`）。
   - 管理模組會修改 AD 的指令只能出現在 `Invoke-ADChangeItem`，而且只能在使用者輸入大寫 `YES` 後執行（`tests/ManagementSafety.Tests.ps1`）。
   - 寫入資料夾權限（`SetAccessControl`）只能出現在 `Save-FolderSecurity`，修改前必須先備份；不可以變更擁有者、中斷繼承、整批覆蓋權限，也不可以修改磁碟根目錄、系統資料夾，以及 SYSTEM / Administrators 的權限。
