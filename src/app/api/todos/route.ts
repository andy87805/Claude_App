import { asUser, body } from '@/lib/server'

/** 新增、修改、打勾都是把整筆存起來 */
export const PUT = async (req: Request) => asUser('save_todo', { todo: (await body(req)).todo ?? {} })
export const DELETE = async (req: Request) => asUser('delete_todo', { todo_id: (await body(req)).id ?? null })
