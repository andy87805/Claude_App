'use client'

import Link from 'next/link'
import { Avatar } from '@/components/Avatar'
import { useAvatars } from '@/lib/useAvatars'
import { useTrip } from '@/lib/useTrip'

export function TripScreen({ tripId }: { tripId: string }) {
  const trip = useTrip(tripId)
  const members = trip.view?.members ?? []
  const avatars = useAvatars(tripId, members)

  if (!trip.view) {
    return <main className="page"><p className="note" role="status">讀取中…</p></main>
  }
  return (
    <main className="page">
      <Link className="back" href="/">回到旅程列表</Link>
      <h1>{trip.view.trip.name}</h1>
      <ul className="faces">
        {members.map((m) => (
          <li key={m.id}><Avatar memberId={m.id} name={m.name} src={avatars[m.id]} /><span>{m.name}</span></li>
        ))}
      </ul>
    </main>
  )
}
