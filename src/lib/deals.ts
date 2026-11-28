import { useCallback, useEffect, useState } from 'react'
import type { DealRow } from '../types/api'
import { CATEGORY_LABELS, distanceKm } from './format'

export type SortMode = 'default' | 'closest' | 'best'

/** Deals whose venue has coordinates (venues can be added before their location is known). */
export function hasCoords<T extends { lat: number | null; lng: number | null }>(row: T): row is T & { lat: number; lng: number } {
  return typeof row.lat === 'number' && typeof row.lng === 'number' && Number.isFinite(row.lat) && Number.isFinite(row.lng)
}

/**
 * - default: featured first (clearly labelled), then live now, then start time
 * - closest: nearest first (needs a location)
 * - best: cheapest first (free first, no price last)
 */
export function sortDeals(deals: DealRow[], mode: SortMode = 'default', userPos?: [number, number] | null): DealRow[] {
  const copy = [...deals]
  if (mode === 'closest' && userPos) {
    // Venues without a location go last.
    const away = (d: DealRow) => (hasCoords(d) ? distanceKm(userPos, [d.lat, d.lng]) : Number.POSITIVE_INFINITY)
    return copy.sort((a, b) => away(a) - away(b))
  }
  if (mode === 'best') {
    const price = (d: DealRow) => (d.price_pence === null ? Number.POSITIVE_INFINITY : d.price_pence)
    return copy.sort((a, b) => price(a) - price(b) || a.start_time.localeCompare(b.start_time))
  }
  return copy.sort(
    (a, b) =>
      Number(b.featured) - Number(a.featured) ||
      Number(b.live_now) - Number(a.live_now) ||
      a.start_time.localeCompare(b.start_time) ||
      a.venue_name.localeCompare(b.venue_name),
  )
}

/** Lower-case words, with a simple plural trim so "pints" finds "pint". */
function terms(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((t) => (t.length > 3 && t.endsWith('s') ? t.slice(0, -1) : t))
}

/** "Where?" search: matches the area or the venue name. */
export function matchesWhere(deal: DealRow, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const haystack = `${deal.area} ${deal.venue_name}`.toLowerCase()
  return haystack.includes(q) || terms(q).every((t) => haystack.includes(t))
}

/** "Food or drink?" search: matches the type, title, items and description. */
export function matchesWhat(deal: DealRow, query: string): boolean {
  if (!query.trim()) return true
  const haystack = [CATEGORY_LABELS[deal.category], deal.category, deal.title, deal.description ?? '', ...deal.items]
    .join(' ')
    .toLowerCase()
  return terms(query).every((t) => haystack.includes(t))
}

export type NearMeStatus = 'off' | 'locating' | 'on' | 'denied' | 'unavailable'

/**
 * "Closest to me": reads the position in the browser only. It is kept in
 * memory, never stored and never sent to the server.
 */
export function useNearMe() {
  const [position, setPosition] = useState<[number, number] | null>(null)
  const [status, setStatus] = useState<NearMeStatus>('off')

  const locate = useCallback(() => {
    if (status === 'on' || status === 'locating') return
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

  return { position, status, locate }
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
