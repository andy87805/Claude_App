import { asUser, body } from '@/lib/server'

export const GET = () => asUser('list_keys')
export const POST = async (req: Request) => asUser('new_key', { kind: String((await body(req)).kind) })
export const DELETE = async (req: Request) => asUser('revoke_key', { kind: String((await body(req)).kind) })
