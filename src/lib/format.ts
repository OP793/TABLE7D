import type { DealCategory } from '../types/api'

/** Minutes since midnight for 'HH:MM' or 'HH:MM:SS'. */
export function minutesOf(time: string): number {
  const [h, m] = time.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

/** ISO weekday, 1 = Monday … 7 = Sunday. */
export function isoDay(date: Date): number {
  return ((date.getDay() + 6) % 7) + 1
}

/** 'YYYY-MM-DD' in the device's local time. */
export function localDate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

/** Parse 'YYYY-MM-DD' as a local date (not UTC). */
export function parseLocalDate(value: string): Date {
  const [y, m, d] = value.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

/** The "night" a moment belongs to: before 6am counts as the previous night. */
export function nightOf(now = new Date()): Date {
  const night = new Date(now)
  if (night.getHours() < 6) night.setDate(night.getDate() - 1)
  night.setHours(0, 0, 0, 0)
  return night
}

/** £12, £3.50, Free. Empty string when there is no price. */
export function formatPrice(pence: number | null | undefined): string {
  if (pence === null || pence === undefined) return ''
  if (pence === 0) return 'Free'
  const pounds = pence / 100
  return Number.isInteger(pounds) ? `£${pounds}` : `£${pounds.toFixed(2)}`
}

/** 9pm, 9:30pm, midnight, noon. */
export function formatTime(time: string): string {
  const total = minutesOf(time)
  const h = Math.floor(total / 60) % 24
  const m = total % 60
  if (h === 0 && m === 0) return 'midnight'
  if (h === 12 && m === 0) return 'noon'
  const suffix = h < 12 ? 'am' : 'pm'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return m === 0 ? `${h12}${suffix}` : `${h12}:${String(m).padStart(2, '0')}${suffix}`
}

/** "9pm–late", "5pm–8pm", "9pm–2am". */
export function timeWindow(start: string | null, end: string | null): string {
  if (!start) return ''
  return `${formatTime(start)}–${end ? formatTime(end) : 'late'}`
}

export function confirmedAgo(days: number): string {
  if (days <= 0) return 'Confirmed today'
  if (days === 1) return 'Confirmed yesterday'
  if (days < 7) return `Confirmed ${days} days ago`
  if (days < 14) return 'Confirmed last week'
  if (days < 60) return `Confirmed ${Math.floor(days / 7)} weeks ago`
  return 'Not confirmed recently'
}

const DAY_NAMES = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays']
const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** "Every day", "Wednesdays", "Thu–Sat", "Wed, Sat". */
export function daysLabel(days: number[]): string {
  const sorted = [...new Set(days)].filter((d) => d >= 1 && d <= 7).sort((a, b) => a - b)
  if (sorted.length === 0) return ''
  if (sorted.length === 7) return 'Every day'
  if (sorted.length === 1) return DAY_NAMES[sorted[0] - 1]
  const consecutive = sorted.every((d, i) => i === 0 || d === sorted[i - 1] + 1)
  if (consecutive && sorted.length >= 3) {
    return `${DAY_SHORT[sorted[0] - 1]}–${DAY_SHORT[sorted[sorted.length - 1] - 1]}`
  }
  return sorted.map((d) => DAY_SHORT[d - 1]).join(', ')
}

export function shortDay(date: Date): string {
  return DAY_SHORT[isoDay(date) - 1]
}

export const CATEGORY_LABELS: Record<DealCategory, string> = {
  drinks: 'Drinks',
  food: 'Food',
  entry: 'Entry',
  other: 'Other',
}

/** Distance in km between two points (haversine). Runs on the device only. */
export function distanceKm(a: [number, number], b: [number, number]): number {
  const R = 6371
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(b[0] - a[0])
  const dLng = toRad(b[1] - a[1])
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export function formatDistance(km: number): string {
  if (km < 1) return `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m`
  return `${km.toFixed(1)} km`
}
