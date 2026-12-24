'use client'

import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { TripScreen } from '@/components/trip/TripScreen'

function Trip() {
  const id = useSearchParams().get('id') ?? ''
  return <TripScreen key={id} tripId={id} />
}

export default function TripPage() {
  return (
    <Suspense>
      <Trip />
    </Suspense>
  )
}
