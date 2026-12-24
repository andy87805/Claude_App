const CODES = [
  'not_member', 'not_owner', 'invite_invalid', 'recovery_required', 'recovery_invalid',
  'trip_full', 'invalid_input', 'gone', 'undo_conflict', 'not_yours', 'trip_changed',
] as const

/** network：連不上或伺服器暫時沒回應，可以重試 */
export type ApiErrorCode = (typeof CODES)[number] | 'network' | 'unknown'

export class ApiError extends Error {
  readonly code: ApiErrorCode
  constructor(code: ApiErrorCode, detail: string = code) {
    super(detail)
    this.name = 'ApiError'
    this.code = code
  }
}

export function toApiError(message: string, status: number): ApiError {
  const known = CODES.find((c) => c === message)
  if (known) return new ApiError(known)
  // 401 是登入憑證剛好過期，重試時會自動換新
  if (status === 0 || status === 401 || status === 408 || status === 429 || status >= 500) return new ApiError('network', message)
  return new ApiError('unknown', message)
}

export const codeOf = (e: unknown): ApiErrorCode => (e instanceof ApiError ? e.code : 'unknown')
