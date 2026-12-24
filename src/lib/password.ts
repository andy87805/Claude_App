/** 和資料庫的規則一樣：全形當成半形，忽略空白和連字號，至少 8 個字 */
export function passwordProblem(password: string): string {
  const length = [...password.normalize('NFKC').replace(/[\s-]/g, '')].length
  if (length < 8) return '密碼至少要 8 個字'
  if (length > 60) return '密碼最多 60 個字'
  return ''
}
