// Friends and pub crawl prototypes. There is no backend for these yet, so the
// crew is sample data and everything is kept on this device.

import { readLocal, writeLocal } from './storage'

export type Plan = 'staying-in' | 'pre-drinks' | 'out-out' | 'heading-home'

export const PLANS: { id: Plan; label: string; hint: string }[] = [
  { id: 'staying-in', label: 'Staying in', hint: 'Quiet one tonight' },
  { id: 'pre-drinks', label: 'Pre-drinks', hint: 'Getting ready' },
  { id: 'out-out', label: 'Out out', hint: 'Out for the night' },
  { id: 'heading-home', label: 'Heading home', hint: 'Calling it a night' },
]

export function planLabel(plan: Plan): string {
  return PLANS.find((p) => p.id === plan)?.label ?? plan
}

export interface Friend {
  id: string
  name: string
  plan: Plan
  /** Where they are, as an area (sample data). */
  where?: string
  /** 'HH:MM' they set their status. */
  since: string
}

export const SAMPLE_CREW: Friend[] = [
  { id: 'f1', name: 'Sam', plan: 'out-out', where: 'Ouseburn', since: '21:10' },
  { id: 'f2', name: 'Priya', plan: 'pre-drinks', where: 'Jesmond', since: '20:30' },
  { id: 'f3', name: 'Jordan', plan: 'out-out', where: 'City Centre', since: '21:40' },
  { id: 'f4', name: 'Ellie', plan: 'staying-in', since: '19:05' },
  { id: 'f5', name: 'Tom', plan: 'heading-home', where: 'Quayside', since: '22:15' },
]

/** Plans you can join someone on. */
export function joinable(plan: Plan): boolean {
  return plan === 'pre-drinks' || plan === 'out-out'
}

export function getMyPlan(): Plan | null {
  return readLocal<Plan | null>('plan', null)
}

export function setMyPlan(plan: Plan | null): void {
  writeLocal('plan', plan ?? undefined)
}

export function getJoined(): string | null {
  return readLocal<string | null>('joined', null)
}

export function setJoined(friendId: string | null): void {
  writeLocal('joined', friendId ?? undefined)
}

export interface SharedCrawl {
  sharedAt: string
  start: string
  end: string
  /** Planner settings, so "Edit the crawl" reopens it as it was. */
  venueIds?: string[]
  stay?: number
  stops: { venueName: string; arrive: string; dealTitle: string | null }[]
  totalPence: number
}

export function getSharedCrawl(): SharedCrawl | null {
  return readLocal<SharedCrawl | null>('crawl', null)
}

export function setSharedCrawl(crawl: SharedCrawl): void {
  writeLocal('crawl', crawl)
}
