import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { CityNotLive } from '../components/CityNotLive'
import { LazyDealsMap } from '../components/LazyDealsMap'
import { CardSkeletons, Empty, ErrorState } from '../components/States'
import { getDealsTonight } from '../lib/api'
import { CITIES } from '../lib/cities'
import { useCity } from '../lib/city'
import { distanceKm, formatPrice, formatTime, minutesOf, timeWindow } from '../lib/format'
import { useAsync } from '../lib/hooks'
import { getSharedCrawl, setSharedCrawl } from '../lib/social'
import type { DealRow } from '../types/api'

const START_TIMES = ['19:00', '20:00', '21:00', '22:00']
const STAYS = [30, 45, 60]
const WALK_KMH = 4.8

interface VenueOption {
  id: string
  name: string
  area: string
  lat: number
  lng: number
  deals: DealRow[]
}

interface Leg {
  venue: VenueOption
  walk: number
  arrive: number
  leave: number
  deal: DealRow
  on: boolean
  note: string | null
}

/** Minutes since the start of the night ('01:00' is 25 * 60). */
function nightMinutes(time: string): number {
  const m = minutesOf(time)
  return m < 6 * 60 ? m + 24 * 60 : m
}

function clock(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

function dealWindow(deal: DealRow): [number, number] {
  const start = nightMinutes(deal.start_time)
  if (!deal.end_time) return [start, 28 * 60] // "late" = until 4am
  let end = nightMinutes(deal.end_time)
  if (end <= start) end += 24 * 60
  return [start, end]
}

function cheapest(deals: DealRow[]): DealRow {
  return [...deals].sort(
    (a, b) => (a.price_pence ?? Number.POSITIVE_INFINITY) - (b.price_pence ?? Number.POSITIVE_INFINITY),
  )[0]
}

function walkMinutes(a: VenueOption, b: VenueOption): number {
  const km = distanceKm([a.lat, a.lng], [b.lat, b.lng]) * 1.3 // streets aren't straight lines
  return Math.max(2, Math.ceil((km / WALK_KMH) * 60))
}

function buildRoute(stops: VenueOption[], start: string, stay: number): Leg[] {
  let t = nightMinutes(start)
  return stops.map((venue, i) => {
    const walk = i === 0 ? 0 : walkMinutes(stops[i - 1], venue)
    t += walk
    const arrive = t
    const leave = t + stay
    t = leave
    const running = venue.deals.filter((d) => {
      const [s, e] = dealWindow(d)
      return s <= arrive && arrive < e
    })
    const deal = cheapest(running.length ? running : venue.deals)
    const on = running.length > 0
    const [s, e] = dealWindow(deal)
    const note = on ? null : arrive < s ? `Deal starts ${formatTime(clock(s))}` : `Deal ends ${formatTime(clock(e))}`
    return { venue, walk, arrive, leave, deal, on, note }
  })
}

export default function PubCrawl() {
  const { city } = useCity()
  const config = CITIES[city]
  // Reopen the last crawl you sent, if there is one.
  const [saved] = useState(getSharedCrawl)
  const [start, setStart] = useState(saved?.start ?? '20:00')
  const [stay, setStay] = useState(saved?.stay ?? 45)
  const [stopIds, setStopIds] = useState<string[]>(saved?.venueIds ?? [])
  const [sent, setSent] = useState(false)

  const { data, error, loading, reload } = useAsync(
    () => (config.live ? getDealsTonight(city) : Promise.resolve(null)),
    [city, config.live],
  )

  const venues = useMemo<VenueOption[]>(() => {
    const map = new Map<string, VenueOption>()
    for (const d of data?.deals ?? []) {
      const v = map.get(d.venue_id)
      if (v) v.deals.push(d)
      else map.set(d.venue_id, { id: d.venue_id, name: d.venue_name, area: d.area, lat: d.lat, lng: d.lng, deals: [d] })
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name))
  }, [data])

  const stops = stopIds.map((id) => venues.find((v) => v.id === id)).filter((v): v is VenueOption => Boolean(v))
  const legs = useMemo(() => buildRoute(stops, start, stay), [stops, start, stay])
  const total = legs.reduce((sum, l) => sum + (l.on && l.deal.price_pence ? l.deal.price_pence : 0), 0)
  const offCount = legs.filter((l) => !l.on).length
  const end = legs.length ? legs[legs.length - 1].leave : nightMinutes(start)

  function toggleVenue(id: string) {
    setSent(false)
    setStopIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))
  }

  function move(index: number, by: -1 | 1) {
    setSent(false)
    setStopIds((ids) => {
      const next = [...ids]
      const target = index + by
      if (target < 0 || target >= next.length) return ids
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }

  function send() {
    setSharedCrawl({
      sharedAt: new Date().toISOString(),
      start: clock(nightMinutes(start)),
      end: clock(end),
      stops: legs.map((l) => ({ venueName: l.venue.name, arrive: clock(l.arrive), dealTitle: l.deal.title })),
      totalPence: total,
      venueIds: legs.map((l) => l.venue.id),
      stay,
    })
    setSent(true)
  }

  if (!config.live) {
    return (
      <div className="page">
        <header>
          <h1 className="page__title">Pub crawl</h1>
        </header>
        <CityNotLive />
      </div>
    )
  }

  return (
    <div className="page crawl">
      <header>
        <h1 className="page__title">Plan a pub crawl</h1>
        <p className="page__subtitle">Pick a start time, then choose venues in the order you want to visit them.</p>
      </header>

      <div className="crawl__options">
        <div className="field">
          <span className="field__label" id="start-label">
            Start time
          </span>
          <div className="chips" role="group" aria-labelledby="start-label">
            {START_TIMES.map((t) => (
              <button key={t} type="button" className="chip" aria-pressed={start === t} onClick={() => setStart(t)}>
                {formatTime(t)}
              </button>
            ))}
            <input
              className="input crawl__time"
              type="time"
              aria-label="Other start time"
              value={start}
              onChange={(e) => e.target.value && setStart(e.target.value)}
            />
          </div>
        </div>
        <div className="field">
          <span className="field__label" id="stay-label">
            Time at each stop
          </span>
          <div className="chips" role="group" aria-labelledby="stay-label">
            {STAYS.map((m) => (
              <button key={m} type="button" className="chip" aria-pressed={stay === m} onClick={() => setStay(m)}>
                {m} min
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="crawl__layout">
        <section className="crawl__venues" aria-labelledby="venues-title">
          <h2 id="venues-title" className="section-title">
            Tonight's venues
          </h2>
          {loading && !data ? (
            <CardSkeletons count={4} />
          ) : error ? (
            <ErrorState message={error} onRetry={reload} />
          ) : venues.length === 0 ? (
            <Empty title="No deals tonight to build a crawl from." />
          ) : (
            <div className="venue-options">
              {venues.map((v) => {
                const index = stopIds.indexOf(v.id)
                const best = cheapest(v.deals)
                return (
                  <button
                    key={v.id}
                    type="button"
                    className="venue-option"
                    aria-pressed={index >= 0}
                    onClick={() => toggleVenue(v.id)}
                  >
                    <span className="venue-option__top">
                      <span className="venue-option__name">{v.name}</span>
                      {index >= 0 && <span className="venue-option__stop">Stop {index + 1}</span>}
                    </span>
                    <span className="venue-option__area">{v.area}</span>
                    <span className="venue-option__deal">
                      {best.title} · {timeWindow(best.start_time, best.end_time)}
                    </span>
                    {v.deals.length > 1 && <span className="venue-option__more">+{v.deals.length - 1} more deal</span>}
                  </button>
                )
              })}
            </div>
          )}
        </section>

        <aside className="crawl__route card" aria-labelledby="route-title">
          <h2 id="route-title" className="section-title">
            Your route
          </h2>
          {legs.length === 0 ? (
            <p className="muted">Choose venues to build your route. Choose one again to remove it.</p>
          ) : (
            <>
              <ol className="route">
                {legs.map((leg, i) => (
                  <li key={leg.venue.id} className="route__stop">
                    {leg.walk > 0 && <p className="route__walk">{leg.walk} min walk</p>}
                    <div className="route__row">
                      <span className="route__time">
                        {formatTime(clock(leg.arrive))}–{formatTime(clock(leg.leave))}
                      </span>
                      <span className="route__controls">
                        <button
                          type="button"
                          className="link-button"
                          disabled={i === 0}
                          onClick={() => move(i, -1)}
                          aria-label={`Move ${leg.venue.name} earlier`}
                        >
                          Earlier
                        </button>
                        <button
                          type="button"
                          className="link-button"
                          disabled={i === legs.length - 1}
                          onClick={() => move(i, 1)}
                          aria-label={`Move ${leg.venue.name} later`}
                        >
                          Later
                        </button>
                      </span>
                    </div>
                    <p className="route__venue">
                      {i + 1}. {leg.venue.name}
                    </p>
                    <p className="route__deal">
                      {leg.deal.title}
                      {leg.on && leg.deal.price_pence !== null && <strong> {formatPrice(leg.deal.price_pence)}</strong>}
                    </p>
                    {leg.note && <p className="route__note">{leg.note}: not counted in the total</p>}
                  </li>
                ))}
              </ol>

              <div className="route__summary">
                <p>
                  {legs.length} {legs.length === 1 ? 'stop' : 'stops'} · {formatTime(clock(nightMinutes(start)))}–
                  {formatTime(clock(end))}
                </p>
                <p className="route__total">
                  Total <strong>{formatPrice(total) || '£0'}</strong>
                </p>
                {offCount > 0 && (
                  <p className="muted">
                    {offCount} {offCount === 1 ? "deal isn't" : "deals aren't"} on when you arrive. Try a different
                    start time or order.
                  </p>
                )}
              </div>

              <button type="button" className="btn btn--primary btn--lg btn--block" onClick={send}>
                Send to my friends
              </button>
              {sent && (
                <p className="notice notice--info" role="status">
                  Sent to your crew. <Link to="/friends">See it on Friends</Link>. (Prototype: nothing leaves this browser
                  yet.)
                </p>
              )}
              <button
                type="button"
                className="btn btn--ghost btn--block"
                onClick={() => {
                  setStopIds([])
                  setSent(false)
                }}
              >
                Start again
              </button>

              <LazyDealsMap deals={legs.map((l) => l.deal)} center={config.center} zoom={config.zoom} className="crawl__map" />
            </>
          )}
        </aside>
      </div>
    </div>
  )
}
