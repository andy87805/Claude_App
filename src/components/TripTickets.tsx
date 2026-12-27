import type { TripSummary } from '@/lib/api'
import { sendOp } from '@/lib/api'
import { TripTicket } from './TripTicket'

type Props = {
  trips: TripSummary[]
  today: string
  label: string
  /** 第一張比較大 */
  big?: boolean
  /** 改好名稱之後；沒給就不能改（例如離線） */
  onRenamed?(id: string, name: string): void
}

/** 一疊車票 */
export const TripTickets = ({ trips, today, label, big = false, onRenamed }: Props) => (
  <ul className="tickets" aria-label={label}>
    {trips.map((t, i) => (
      <li key={t.id}>
        <TripTicket trip={t} today={today} first={big && i === 0} onRename={onRenamed && (async (name, id) => {
          await sendOp(t.id, id, { t: 'trip.update', patch: { name } })
          onRenamed(t.id, name)
        })} />
      </li>
    ))}
  </ul>
)
