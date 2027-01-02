import { readdirSync, readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'

const dir = new URL('../../supabase/migrations/', import.meta.url)

/** 在記憶體裡開一個資料庫，套用所有 migration。角色和擴充套件的位置跟 Supabase 一樣 */
export async function openDb(): Promise<PGlite> {
  const db = await PGlite.create({ extensions: { pgcrypto } })
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema extensions; grant usage on schema extensions to public; create extension pgcrypto schema extensions;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;`)
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'))
  return db
}

/** 用網站伺服器的身分（anon）呼叫函式 */
export async function call(db: PGlite, fn: string, args: Record<string, unknown> = {}): Promise<any> {
  const names = Object.keys(args)
  const sql = `select to_json(public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')})) as v`
  return db.transaction(async (tx) => {
    await tx.query('set local role anon')
    return (await tx.query<{ v: unknown }>(sql, names.map((n) => args[n]))).rows[0]?.v ?? null
  })
}
