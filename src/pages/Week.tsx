import { useMemo } from 'react'
import { useSearchParams } from 'react-router'
import { CityNotLive } from '../components/CityNotLive'
import { DealList } from '../components/DealList'
import { CardSkeletons, Empty, ErrorState } from '../components/States'
import { getDealsForNight, type DealsResult } from '../lib/api'
import { CITIES } from '../lib/cities'
import { useCity } from '../lib/city'
import { sortDeals } from '../lib/deals'
import { groupOffers } from '../lib/offers'
import { addDays, formatPrice, formatTime, localDate, minutesOf, nightOf, parseLocalDate } from '../lib/format'
import { useAsync } from '../lib/hooks'
import type { DealRow } from '../types/api'

interface Night {
  value: string
  dayName: string
  dateLabel: string
}

function fromLabel(deals: DealRow[]): string {
  const prices = deals.map((d) => d.price_pence).filter((p): p is number => p !== null)
  if (prices.length === 0) return ''
  const min = Math.min(...prices)
  return min === 0 ? 'some free' : `from ${formatPrice(min)}`
}

/** Deals grouped by start time, earliest first. */
function groupByStart(deals: DealRow[]): { start: string; deals: DealRow[] }[] {
  const groups = new Map<string, DealRow[]>()
  for (const deal of deals) {
    const key = deal.start_time.slice(0, 5)
    groups.set(key, [...(groups.get(key) ?? []), deal])
  }
  return [...groups.entries()]
    .sort(([a], [b]) => minutesOf(a) - minutesOf(b))
    .map(([start, list]) => ({ start, deals: sortDeals(list) }))
}

export default function Week() {
  const { city } = useCity()
  const config = CITIES[city]
  const [params, setParams] = useSearchParams()

  const nights = useMemo<Night[]>(() => {
    const start = nightOf()
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(start, i)
      return {
        value: localDate(date),
        dayName: i === 0 ? 'Tonight' : date.toLocaleDateString('en-GB', { weekday: 'long' }),
        dateLabel: date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
      }
    })
  }, [])

  const requested = params.get('night')
  const selected = nights.some((n) => n.value === requested) ? requested! : nights[0].value

  const { data, error, loading, reload } = useAsync<DealsResult[] | null>(
    () => (config.live ? Promise.all(nights.map((n) => getDealsForNight(city, n.value))) : Promise.resolve(null)),
    [city, config.live, nights],
  )

  if (!config.live) {
    return (
      <div className="page">
        <header>
          <h1 className="page__title">This week in {config.name}</h1>
        </header>
        <CityNotLive />
      </div>
    )
  }

  const byNight = new Map(nights.map((n, i) => [n.value, data?.[i]?.deals ?? []]))
  const selectedDeals = byNight.get(selected) ?? []
  const groups = groupByStart(selectedDeals)
  const offline = data?.some((r) => r.offline)
  const selectedName = parseLocalDate(selected).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <div className="page week">
      <header>
        <h1 className="page__title">This week in {config.name}</h1>
        <p className="page__subtitle">Choose a night to see what's on.</p>
      </header>

      {error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <>
          <div className="day-tiles" role="group" aria-label="Night">
            {nights.map((n) => {
              const deals = byNight.get(n.value) ?? []
              return (
                <button
                  key={n.value}
                  type="button"
                  className="day-tile"
                  aria-pressed={n.value === selected}
                  onClick={() => setParams({ night: n.value }, { replace: true })}
                >
                  <span className="day-tile__day">{n.dayName}</span>
                  <span className="day-tile__date">{n.dateLabel}</span>
                  {loading && !data ? (
                    <span className="day-tile__count">…</span>
                  ) : (
                    <>
                      <span className="day-tile__count">
                        {groupOffers(deals).length} {groupOffers(deals).length === 1 ? 'deal' : 'deals'}
                      </span>
                      <span className="day-tile__from">{fromLabel(deals)}</span>
                    </>
                  )}
                </button>
              )
            })}
          </div>

          {offline && (
            <p className="notice notice--info">
              {navigator.onLine ? "Couldn't reach the server." : "You're offline."} Showing the last deals we saved.
            </p>
          )}

          <section className="week__night" aria-live="polite">
            <h2 className="week__night-title">{selectedName}</h2>
            {loading && !data ? (
              <CardSkeletons />
            ) : groups.length === 0 ? (
              <Empty title="No deals listed for this night yet." />
            ) : (
              groups.map((group) => (
                <div key={group.start} className="time-group">
                  <h3 className="time-group__title">Starts {formatTime(group.start)}</h3>
                  <DealList deals={group.deals} />
                </div>
              ))
            )}
          </section>
        </>
      )}
    </div>
  )
}
