// Hand-built pub crawls. There is no backend for saving these yet (issue #5),
// so the last one is kept on this device.

import { readLocal, writeLocal } from './storage'

export interface SharedCrawl {
  sharedAt: string
  start: string
  end: string
  /** Planner settings, so the crawl reopens as it was. */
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
