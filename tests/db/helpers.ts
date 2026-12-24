import { execFileSync } from 'node:child_process'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

type Env = { API_URL: string; PUBLISHABLE_KEY: string }

function localEnv(): Env {
  if (process.env.TEST_API_URL && process.env.TEST_KEY)
    return { API_URL: process.env.TEST_API_URL, PUBLISHABLE_KEY: process.env.TEST_KEY }
  const out = execFileSync('npx', ['supabase', 'status', '-o', 'json'], { stdio: ['ignore', 'pipe', 'ignore'] })
  return JSON.parse(out.toString()) as Env
}

const env = localEnv()

export async function newUser(): Promise<SupabaseClient> {
  const client = createClient(env.API_URL, env.PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { error } = await client.auth.signInAnonymously()
  if (error) throw error
  return client
}

export type NewTrip = { tripId: string; inviteCode: string; recoveryCode: string }

export async function newTrip(user: SupabaseClient, others: string[] = []): Promise<NewTrip> {
  const { data, error } = await user.rpc('create_trip', {
    p_name: '測試旅程',
    p_start: '2027-02-10',
    p_end: '2027-02-12',
    p_tz: 'Asia/Taipei',
    p_my_name: '甲',
    p_others: others,
  })
  if (error) throw new Error(error.message)
  return data as NewTrip
}
