import { execFileSync } from 'node:child_process'

/** 用管理員身分直接對本機資料庫下指令；只有測試用得到 */
export const sql = (query: string): string =>
  execFileSync('docker', ['exec', '-i', 'supabase_db_family-trip', 'psql', '-U', 'postgres', '-Atq', '-v', 'ON_ERROR_STOP=1'], { input: query }).toString().trim()

export const quote = (s: string) => `'${s.replaceAll("'", "''")}'`

let n = 0
/** 建立一個新的家庭，回傳密碼 */
export function makeFamily(names: string[]): string {
  const password = `test-${process.pid}-${Date.now().toString(36)}-${n++}`
  sql(`select private.create_family(${quote(password)}, array[${names.map(quote).join(',')}])`)
  return password
}
