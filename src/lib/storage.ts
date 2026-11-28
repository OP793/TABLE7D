// Small, failure-tolerant wrappers around localStorage / sessionStorage.
// Storage can throw (private mode, blocked site data), so every access is guarded.

import type { CitySlug, DealRow, StartCheckinResult } from '../types/api'
import { isCity } from './cities'

const PREFIX = 'ncl:'

function read<T>(store: Storage | undefined, key: string, fallback: T): T {
  try {
    const raw = store?.getItem(PREFIX + key)
    return raw === null || raw === undefined ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

function write(store: Storage | undefined, key: string, value: unknown): void {
  try {
    if (value === undefined) store?.removeItem(PREFIX + key)
    else store?.setItem(PREFIX + key, JSON.stringify(value))
  } catch {
    /* storage unavailable: carry on without it */
  }
}

const local = typeof window !== 'undefined' ? window.localStorage : undefined
const session = typeof window !== 'undefined' ? window.sessionStorage : undefined

// 18+ gate ------------------------------------------------------------------

export type AgeAnswer = 'yes' | 'no' | null

export function getAgeAnswer(): AgeAnswer {
  const value = read<string | null>(local, 'age', null)
  return value === 'yes' || value === 'no' ? value : null
}

export function setAgeAnswer(answer: AgeAnswer): void {
  write(local, 'age', answer ?? undefined)
}

// First visit: the login page is shown once, until the visitor picks an option.

export function getWelcomed(): boolean {
  return read<boolean>(local, 'welcomed', false)
}

export function setWelcomed(): void {
  write(local, 'welcomed', true)
}

// Friends + pub crawl prototypes (kept on this device only) ------------------

export function readLocal<T>(key: string, fallback: T): T {
  return read<T>(local, key, fallback)
}

export function writeLocal(key: string, value: unknown): void {
  write(local, key, value)
}

// City ----------------------------------------------------------------------

export function getCity(): CitySlug {
  const value = read<string>(local, 'city', 'newcastle')
  return isCity(value) ? value : 'newcastle'
}

export function setCity(city: CitySlug): void {
  write(local, 'city', city)
}

// Views logged this session (one per deal per session) -----------------------

export function markViewed(dealId: string): boolean {
  const viewed = read<string[]>(session, 'viewed', [])
  if (viewed.includes(dealId)) return false
  write(session, 'viewed', [...viewed, dealId])
  return true
}

// Saved deals (local list; a snapshot so they show offline) -------------------

export function getSaved(): DealRow[] {
  return read<DealRow[]>(local, 'saved', [])
}

export function isSaved(dealId: string): boolean {
  return getSaved().some((d) => d.id === dealId)
}

export function toggleSaved(deal: DealRow): boolean {
  const saved = getSaved()
  const exists = saved.some((d) => d.id === deal.id)
  write(local, 'saved', exists ? saved.filter((d) => d.id !== deal.id) : [deal, ...saved])
  return !exists
}

// Last deals response, so the app opens offline -------------------------------

export interface CachedDeals {
  savedAt: string
  deals: DealRow[]
}

export function getCachedDeals(key: string): CachedDeals | null {
  return read<CachedDeals | null>(local, `deals:${key}`, null)
}

export function setCachedDeals(key: string, deals: DealRow[]): void {
  write(local, `deals:${key}`, { savedAt: new Date().toISOString(), deals })
}

// Preferred view on Tonight -------------------------------------------------

export function getViewMode(): 'map' | 'list' {
  return read<string>(local, 'view', 'map') === 'list' ? 'list' : 'map'
}

export function setViewMode(mode: 'map' | 'list'): void {
  write(local, 'view', mode)
}

// Active check-in code per deal (survives a refresh, not a new session) -----


export function getActiveCheckin(dealId: string): StartCheckinResult | null {
  return read<StartCheckinResult | null>(session, `checkin:${dealId}`, null)
}

export function setActiveCheckin(dealId: string, value: StartCheckinResult | null): void {
  write(session, `checkin:${dealId}`, value ?? undefined)
}

// "Still on?" answers given this session ----------------------------------

export function getConfirmAnswer(dealId: string): 'yes' | 'ended' | null {
  return read<'yes' | 'ended' | null>(session, `confirm:${dealId}`, null)
}

export function setConfirmAnswer(dealId: string, answer: 'yes' | 'ended'): void {
  write(session, `confirm:${dealId}`, answer)
}

// Staff: last venue picked --------------------------------------------------

export function getLastVenue(): string | null {
  return read<string | null>(local, 'venue', null)
}

export function setLastVenue(id: string): void {
  write(local, 'venue', id)
}

// Raw helpers for the mock backend ------------------------------------------

export const rawLocal = { read: <T,>(key: string, fallback: T) => read(local, key, fallback), write: (key: string, value: unknown) => write(local, key, value) }
