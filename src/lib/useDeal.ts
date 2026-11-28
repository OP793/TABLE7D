import { useEffect, useState } from 'react'
import type { CitySlug, DealRow } from '../types/api'
import { errorMessage, getDeal, peekDeal } from './api'
import { CITY_LIST } from './cities'
import { getCity } from './storage'

export interface DealState {
  deal: DealRow | null
  loading: boolean
  error: string | null
  notFound: boolean
  reload: () => void
}

/** Shows the last-seen copy straight away, then refreshes it from the API. */
export function useDeal(id: string | undefined): DealState {
  const [deal, setDeal] = useState<DealRow | null>(() => (id ? (peekDeal(id) ?? null) : null))
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    if (!id) return
    let alive = true
    setLoading(true)
    setError(null)
    ;(async () => {
      const known = peekDeal(id)
      const first: CitySlug = getCity()
      const order = [first, ...CITY_LIST.map((c) => c.slug).filter((c) => c !== first)]
      try {
        for (const city of order) {
          // Only search the other city if this deal isn't already known.
          if (known && city !== first) break
          const found = await getDeal(id, city)
          if (found) {
            if (alive) {
              setDeal(found)
              setNotFound(false)
            }
            return
          }
        }
        if (alive && !known) setNotFound(true)
      } catch (err) {
        if (alive) setError(errorMessage(err))
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [id, nonce])

  return { deal, loading, error, notFound, reload: () => setNonce((n) => n + 1) }
}
