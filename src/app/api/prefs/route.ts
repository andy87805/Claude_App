import { readPrefs } from '@/lib/prefs'
import { asUser, body } from '@/lib/server'

export const PUT = async (req: Request) => asUser('save_prefs', { prefs: readPrefs(await body(req)) })
