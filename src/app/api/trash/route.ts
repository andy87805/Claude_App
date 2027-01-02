import { asUser } from '@/lib/server'

/** 30 天內刪掉的行程 */
export const GET = () => asUser('list_deleted')
