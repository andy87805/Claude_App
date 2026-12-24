import { photoStop } from '@/lib/api'
import { findPhotos } from '@/lib/photos'
import type { Op } from '@/lib/types'
import { useTripContext } from './context'
import { photoQuery } from './PhotoBox'

/** 加進行程，存好後在背景自動找照片。沒有把握就不放，之後可以自己挑 */
export function useAddStop() {
  const { view, dispatch, refresh } = useTripContext()
  return async (op: Extract<Op, { t: 'stop.add' }>) => {
    const { stop, at } = op
    const kind = stop.kind ?? 'place'
    if ((await dispatch(op)) !== 'saved' || (kind !== 'place' && kind !== 'stay')) return
    try {
      const found = (await findPhotos(photoQuery({ ...stop, ...at }, view.trip.tz)))[0]
      if (!found?.sure) return
      const { src, page, by } = found
      if (await photoStop(view.trip.id, stop, { src, page, by })) refresh()
    } catch {
      // 找不到照片不影響行程
    }
  }
}
