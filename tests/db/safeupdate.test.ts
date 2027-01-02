import type { PGlite } from '@electric-sql/pglite'
import { openDb } from './open'

let db: PGlite
beforeAll(async () => { db = await openDb() })
afterAll(() => db.close())

// 網站連的 Supabase 會載入 safeupdate：沒有 WHERE 的 UPDATE／DELETE 一律拒絕。
// 測試用的資料庫沒有這個擴充，所以直接檢查每個函式的內容
test('函式裡的 UPDATE 和 DELETE 都有 WHERE', async () => {
  const { rows } = await db.query<{ name: string; body: string }>(`select p.proname as name, p.prosrc as body
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private')`)
  const changes = rows.flatMap(({ name, body }) => (body.match(/\b(update|delete\s+from)\s+private\.[^;]*/gi) ?? []).map((sql) => ({ name, sql })))
  expect(changes.length).toBeGreaterThan(5)
  expect(changes.filter(({ sql }) => !/\bwhere\b/i.test(sql))).toEqual([])
})
