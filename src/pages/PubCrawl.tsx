import { useMemo, useState } from 'react'
import { CityNotLive } from '../components/CityNotLive'
import { LazyCrawlMap } from '../components/LazyCrawlMap'
import { SocialTabs } from '../components/SocialTabs'
import { CardSkeletons, Empty, ErrorState } from '../components/States'
import { api, errorMessage, getDealsForNight, getDealsTonight, planCrawl } from '../lib/api'
import { CITIES } from '../lib/cities'
import { useCity } from '../lib/city'
import { hasCoords } from '../lib/deals'
import { addDays, distanceKm, formatPrice, formatTime, localDate, minutesOf, nightOf, timeWindow } from '../lib/format'
import { useAsync } from '../lib/hooks'
import { getSharedCrawl, setSharedCrawl } from '../lib/social'
import type { DealRow, PlanCrawlResult } from '../types/api'

const START_TIMES = ['19:00', '20:00', '21:00', '22:00']
const STAYS = [30, 45, 60]
// The planner plans 2 to 12 stops (MAX_STOPS in supabase/functions/plan-crawl/crawl.ts).
const MIN_STOPS = 2
const MAX_STOPS = 12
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

function km(a: VenueOption, b: VenueOption): number {
  return distanceKm([a.lat, a.lng], [b.lat, b.lng])
}

/** Total walking distance of a route, in km. */
function routeKm(order: VenueOption[]): number {
  let total = 0
  for (let i = 1; i < order.length; i++) total += km(order[i - 1], order[i])
  return total
}

function* permutations<T>(items: T[]): Generator<T[]> {
  if (items.length <= 1) {
    yield items
    return
  }
  for (let i = 0; i < items.length; i++) {
    const rest = [...items.slice(0, i), ...items.slice(i + 1)]
    for (const p of permutations(rest)) yield [items[i], ...p]
  }
}

/** Nearest-neighbour from every start, then 2-opt; for larger crawls where trying every order is too slow. */
function heuristicOrder(stops: VenueOption[]): VenueOption[] {
  let best = stops
  let bestKm = Number.POSITIVE_INFINITY
  for (const first of stops) {
    const order = [first]
    const left = stops.filter((s) => s !== first)
    while (left.length) {
      const last = order[order.length - 1]
      left.sort((a, b) => km(last, a) - km(last, b))
      order.push(left.shift()!)
    }
    let improved = true
    while (improved) {
      improved = false
      for (let i = 0; i < order.length - 1; i++) {
        for (let j = i + 1; j < order.length; j++) {
          const candidate = [...order.slice(0, i), ...order.slice(i, j + 1).reverse(), ...order.slice(j + 1)]
          if (routeKm(candidate) < routeKm(order) - 1e-9) {
            order.splice(0, order.length, ...candidate)
            improved = true
          }
        }
      }
    }
    const d = routeKm(order)
    if (d < bestKm) {
      best = [...order]
      bestKm = d
    }
  }
  return best
}

/**
 * The order with the shortest total walk. When two orders are within about a minute's walk of each other,
 * prefer the one where more deals are on when you arrive.
 */
function shortestWalkOrder(stops: VenueOption[], start: string, stay: number): VenueOption[] {
  if (stops.length < 2) return stops
  if (stops.length > 7) return heuristicOrder(stops)
  const all = [...permutations(stops)].map((order) => ({ order, d: routeKm(order) }))
  const shortest = Math.min(...all.map((c) => c.d))
  // ~80 m is about a minute's walk.
  const close = all
    .filter((c) => c.d <= shortest + 0.08)
    .map((c) => ({ ...c, off: buildRoute(c.order, start, stay).filter((l) => !l.on).length }))
  close.sort((a, b) => a.off - b.off || a.d - b.d)
  return close[0].order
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

/** Tonight and the next 13 nights: the planner plans up to two weeks ahead. */
function crawlNights(): { value: string; label: string; heading: string }[] {
  const first = nightOf()
  return Array.from({ length: 14 }, (_, i) => {
    const date = addDays(first, i)
    const short = date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
    const label = i === 0 ? 'Tonight' : i === 1 ? `Tomorrow (${short})` : short
    const heading = i === 0 ? "Tonight's venues" : i === 1 ? "Tomorrow's venues" : `Venues on ${short}`
    return { value: localDate(date), label, heading }
  })
}

export default function PubCrawl() {
  const { city } = useCity()
  const config = CITIES[city]
  // Reopen the last crawl you sent, if there is one.
  const [saved] = useState(getSharedCrawl)
  const nights = useMemo(crawlNights, [])
  const [night, setNight] = useState(nights[0].value)
  const isTonight = night === nights[0].value
  const nightInfo = nights.find((n) => n.value === night) ?? nights[0]
  const [start, setStart] = useState(saved?.start ?? '20:00')
  const [stay, setStay] = useState(saved?.stay ?? 45)
  const [stopIds, setStopIds] = useState<string[]>(saved?.venueIds ?? [])
  const [sent, setSent] = useState(false)
  const [manualOrder, setManualOrder] = useState(false)
  // A crawl from the backend planner (plan-crawl). Shown as planned until the route is changed.
  const [plan, setPlan] = useState<PlanCrawlResult | null>(null)
  const [planStops, setPlanStops] = useState(4)
  const [planning, setPlanning] = useState(false)
  const [planError, setPlanError] = useState<string | null>(null)
  const [shareLink, setShareLink] = useState<string | null>(null)
  const [shareError, setShareError] = useState<string | null>(null)
  const [sharing, setSharing] = useState(false)

  const { data, error, loading, reload } = useAsync(
    () => (config.live ? (isTonight ? getDealsTonight(city) : getDealsForNight(city, night)) : Promise.resolve(null)),
    [city, config.live, night, isTonight],
  )

  const venues = useMemo<VenueOption[]>(() => {
    const map = new Map<string, VenueOption>()
    // Walking times need coordinates, so only venues with a location can join a route.
    for (const d of (data?.deals ?? []).filter(hasCoords)) {
      const v = map.get(d.venue_id)
      if (v) v.deals.push(d)
      else map.set(d.venue_id, { id: d.venue_id, name: d.venue_name, area: d.area, lat: d.lat, lng: d.lng, deals: [d] })
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name))
  }, [data])

  const chosen = useMemo(
    () => stopIds.map((id) => venues.find((v) => v.id === id)).filter((v): v is VenueOption => Boolean(v)),
    [stopIds, venues],
  )
  // By default the stops are put in the order with the shortest walk; moving one by hand switches that off.
  const stops = useMemo(
    () => (manualOrder ? chosen : shortestWalkOrder(chosen, start, stay)),
    [chosen, manualOrder, start, stay],
  )
  const legs = useMemo(() => buildRoute(stops, start, stay), [stops, start, stay])
  const walkTotal = legs.reduce((sum, l) => sum + l.walk, 0)
  const shortestWalk = useMemo(
    () => buildRoute(shortestWalkOrder(chosen, start, stay), start, stay).reduce((sum, l) => sum + l.walk, 0),
    [chosen, start, stay],
  )
  const total = legs.reduce((sum, l) => sum + (l.on && l.deal.price_pence ? l.deal.price_pence : 0), 0)
  const offCount = legs.filter((l) => !l.on).length
  const end = legs.length ? legs[legs.length - 1].leave : nightMinutes(start)

  const planIds = plan?.crawl.stops.map((s) => s.venue_id) ?? []
  const showingPlan = plan !== null && planIds.length === stopIds.length && planIds.every((id, i) => stopIds[i] === id)

  async function planForMe() {
    setPlanning(true)
    setPlanError(null)
    setShareLink(null)
    setSent(false)
    try {
      const result = await planCrawl({ city_id: city, start_time: start, stops: planStops, ...(isTonight ? {} : { night }) })
      setPlan(result)
      // Keep the planner's order (it already checked opening times and walking).
      setManualOrder(true)
      setStopIds(result.crawl.stops.map((s) => s.venue_id))
    } catch (err) {
      setPlanError(errorMessage(err))
    } finally {
      setPlanning(false)
    }
  }

  /** Share a planned crawl: make it public on the backend and hand out its link. */
  async function sharePlan() {
    if (!plan) return
    setSharing(true)
    setShareError(null)
    try {
      await api.shareCrawl(plan.crawl.id)
      const link = `${window.location.origin}/crawl/shared/${plan.crawl.id}`
      setShareLink(link)
      send()
      if (navigator.share) {
        await navigator.share({ title: plan.crawl.title, text: 'Pub crawl on NorBea', url: link }).catch(() => {})
      } else {
        await navigator.clipboard?.writeText(link).catch(() => {})
      }
    } catch (err) {
      setShareError(errorMessage(err))
    } finally {
      setSharing(false)
    }
  }

  function chooseNight(value: string) {
    setNight(value)
    setPlan(null)
    setPlanError(null)
    setShareLink(null)
    setSent(false)
  }

  function toggleVenue(id: string) {
    setSent(false)
    setStopIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))
  }

  function move(index: number, by: -1 | 1) {
    const target = index + by
    if (target < 0 || target >= stops.length) return
    // Start from the order on screen, which may be the shortest-walk order.
    const next = stops.map((s) => s.id)
    ;[next[index], next[target]] = [next[target], next[index]]
    setSent(false)
    setManualOrder(true)
    setStopIds(next)
  }

  function orderByShortestWalk() {
    setSent(false)
    setManualOrder(false)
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
        <SocialTabs />
        <CityNotLive />
      </div>
    )
  }

  return (
    <div className="page crawl">
      <SocialTabs>
        <p className="page__subtitle crawl__intro">
          Plan a pub crawl: pick a start time and the venues you want, on the map or the list. We put them in the order
          with the shortest walk between each one.
        </p>
      </SocialTabs>

      <div className="crawl__options">
        <div className="field">
          <label className="field__label" htmlFor="crawl-night">
            Night
          </label>
          <select id="crawl-night" className="input crawl__night" value={night} onChange={(e) => chooseNight(e.target.value)}>
            {nights.map((n) => (
              <option key={n.value} value={n.value}>
                {n.label}
              </option>
            ))}
          </select>
        </div>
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
        <div className="field">
          <span className="field__label" id="stops-label">
            Number of stops
          </span>
          <div className="stepper" role="group" aria-labelledby="stops-label">
            <button
              type="button"
              className="stepper__btn"
              aria-label="Fewer stops"
              disabled={planStops <= MIN_STOPS}
              onClick={() => setPlanStops((n) => Math.max(MIN_STOPS, n - 1))}
            >
              −
            </button>
            <output className="stepper__value" aria-live="polite">
              {planStops} stops
            </output>
            <button
              type="button"
              className="stepper__btn"
              aria-label="More stops"
              disabled={planStops >= MAX_STOPS}
              onClick={() => setPlanStops((n) => Math.min(MAX_STOPS, n + 1))}
            >
              +
            </button>
          </div>
        </div>
        {/* Last in the list: plans a route from the options above. */}
        <div className="crawl__plan-action">
          <button type="button" className="btn btn--primary btn--lg" disabled={planning} onClick={() => void planForMe()}>
            {planning ? 'Planning…' : `Plan from ${formatTime(start)}`}
          </button>
          {planError && (
            <p className="notice notice--error" role="alert">
              {planError}
            </p>
          )}
        </div>
      </div>

      <div className="crawl__layout">
        <section className="crawl__venues" aria-labelledby="venues-title">
          <h2 id="venues-title" className="section-title">
            {nightInfo.heading}
          </h2>
          {loading && !data ? (
            <CardSkeletons count={4} />
          ) : error ? (
            <ErrorState message={error} onRetry={reload} />
          ) : venues.length === 0 ? (
            <Empty title={isTonight ? 'No deals tonight to build a crawl from.' : 'No deals that night to build a crawl from.'} />
          ) : (
            <div className="venue-options">
              {venues.map((v) => {
                // Number badges follow the walking order, not the order venues were tapped.
                const index = stops.findIndex((s) => s.id === v.id)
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
          <LazyCrawlMap
            venues={venues}
            stops={stops}
            center={config.center}
            zoom={config.zoom}
            onToggle={toggleVenue}
            className="crawl__map"
          />
          {showingPlan && plan && (
            <div className="crawl__plan-info">
              <p className="crawl__plan-title">{plan.crawl.title}</p>
              {plan.crawl.summary && <p className="muted">{plan.crawl.summary}</p>}
              <p className="muted">
                {plan.crawl.generated_by === 'ai' ? 'Planned by AI' : 'Planned with the simple planner'}. Change any
                stop and it becomes your own route.
              </p>
              {plan.warnings.map((w) => (
                <p key={w} className="notice notice--info">
                  {w}
                </p>
              ))}
            </div>
          )}
          {legs.length === 0 ? (
            <p className="muted">
              Tap venues on the map or in the list to build your route. Tap one again to remove it.
            </p>
          ) : showingPlan && plan ? (
            <>
              <ol className="route">
                {plan.crawl.stops.map((stop) => (
                  <li key={stop.venue_id} className="route__stop">
                    {stop.walk_minutes > 0 && <p className="route__walk">{stop.walk_minutes} min walk</p>}
                    <div className="route__row">
                      <span className="route__time">
                        {formatTime(stop.arrive)}–{formatTime(stop.leave)}
                      </span>
                    </div>
                    <p className="route__venue">
                      {stop.order}. {stop.venue_name}
                    </p>
                    <p className="route__deal">
                      {stop.deal_title}
                      {stop.price_pence !== null && <strong> {formatPrice(stop.price_pence)}</strong>}
                    </p>
                    {stop.note && <p className="muted">{stop.note}</p>}
                  </li>
                ))}
              </ol>
              <div className="route__summary">
                <p>
                  {plan.crawl.stops.length} stops · {formatTime(plan.crawl.stops[0].arrive)}–
                  {formatTime(plan.crawl.stops[plan.crawl.stops.length - 1].leave)}
                </p>
                <p className="route__total">
                  About <strong>{formatPrice(plan.estimated_spend_pence) || '£0'}</strong>
                </p>
              </div>
              {plan.crawl.safety_tips.length > 0 && (
                <ul className="crawl__tips">
                  {plan.crawl.safety_tips.map((tip) => (
                    <li key={tip}>{tip}</li>
                  ))}
                </ul>
              )}
              <button type="button" className="btn btn--primary btn--lg btn--block" disabled={sharing} onClick={() => void sharePlan()}>
                {sharing ? 'Making a link…' : 'Get a link to share'}
              </button>
              {shareError && (
                <p className="notice notice--error" role="alert">
                  {shareError}
                </p>
              )}
              {shareLink && (
                <p className="notice notice--info" role="status">
                  Shared. Anyone with the link can open it: <a href={shareLink}>{shareLink}</a>
                </p>
              )}
              <button
                type="button"
                className="btn btn--ghost btn--block"
                onClick={() => {
                  setStopIds([])
                  setPlan(null)
                  setShareLink(null)
                  setSent(false)
                  setManualOrder(false)
                }}
              >
                Start again
              </button>
            </>
          ) : (
            <>
              {legs.length > 1 &&
                (manualOrder ? (
                  <div className="crawl__order">
                    <p className="muted">
                      Your own order: {walkTotal} min walking
                      {walkTotal > shortestWalk && ` (${walkTotal - shortestWalk} min more than the shortest)`}.
                    </p>
                    <button type="button" className="btn btn--ghost" onClick={orderByShortestWalk}>
                      Order for the shortest walk
                    </button>
                  </div>
                ) : (
                  <p className="crawl__order muted">
                    Ordered for the shortest walk: {walkTotal} min in total. Use Earlier and Later to change it.
                  </p>
                ))}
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
                  {walkTotal > 0 && ` · ${walkTotal} min walking`}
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
                Save this crawl
              </button>
              {sent && (
                <p className="notice notice--info" role="status">
                  Saved on this device. It'll be here next time you open Pub crawl. To get a link you can send to
                  friends, use "Plan it for me".
                </p>
              )}
              <button
                type="button"
                className="btn btn--ghost btn--block"
                onClick={() => {
                  setStopIds([])
                  setPlan(null)
                  setSent(false)
                  setManualOrder(false)
                }}
              >
                Start again
              </button>
            </>
          )}
        </aside>
      </div>
    </div>
  )
}
