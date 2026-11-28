import { useCallback, useEffect, useState } from 'react'
import type { DealRow } from '../types/api'
import { distanceKm } from './format'

/** Featured first (clearly labelled), then live now, then by start time. With a location, nearest first. */
export function sortDeals(deals: DealRow[], userPos?: [number, number] | null): DealRow[] {
  const copy = [...deals]
  if (userPos) {
    return copy.sort((a, b) => distanceKm(userPos, [a.lat, a.lng]) - distanceKm(userPos, [b.lat, b.lng]))
  }
  return copy.sort(
    (a, b) =>
      Number(b.featured) - Number(a.featured) ||
      Number(b.live_now) - Number(a.live_now) ||
      a.start_time.localeCompare(b.start_time) ||
      a.venue_name.localeCompare(b.venue_name),
  )
}

export type NearMeStatus = 'off' | 'locating' | 'on' | 'denied' | 'unavailable'

/**
 * "Near me": reads the position in the browser only. It is kept in memory,
 * never stored and never sent to the server.
 */
export function useNearMe() {
  const [position, setPosition] = useState<[number, number] | null>(null)
  const [status, setStatus] = useState<NearMeStatus>('off')

  const toggle = useCallback(() => {
    if (status === 'on' || status === 'locating') {
      setPosition(null)
      setStatus('off')
      return
    }
    if (!('geolocation' in navigator)) {
      setStatus('unavailable')
      return
    }
    setStatus('locating')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPosition([pos.coords.latitude, pos.coords.longitude])
        setStatus('on')
      },
      (err) => {
        setPosition(null)
        setStatus(err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable')
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    )
  }, [status])

  return { position, status, toggle }
}

/** True while the browser reports being offline. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [])
  return online
}
