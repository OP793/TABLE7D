import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { CityNotLive } from '../components/CityNotLive'
import { DealList } from '../components/DealList'
import { LazyDealsMap } from '../components/LazyDealsMap'
import { CardSkeletons, Empty, ErrorState } from '../components/States'
import { getDealsTonight } from '../lib/api'
import { CITIES } from '../lib/cities'
import { useCity } from '../lib/city'
import { sortDeals, useNearMe, type SortMode } from '../lib/deals'
import { groupOffers } from '../lib/offers'
import { formatTime } from '../lib/format'
import { useAsync, useMediaQuery, WIDE } from '../lib/hooks'

const SORTS: { mode: SortMode; label: string }[] = [
  { mode: 'default', label: 'Suggested' },
  { mode: 'best', label: 'Cheapest' },
  { mode: 'closest', label: 'Nearest' },
]

function todayLabel(): string {
  return new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
}

export default function Tonight() {
  const wide = useMediaQuery(WIDE)
  const { city } = useCity()
  const config = CITIES[city]
  const [params, setParams] = useSearchParams()
  const sort: SortMode = params.get('sort') === 'closest' ? 'closest' : params.get('sort') === 'best' ? 'best' : 'default'
  const [hoveredVenue, setHoveredVenue] = useState<string | null>(null)

  const near = useNearMe()
  const { data, error, loading, reload } = useAsync(
    () => (config.live ? getDealsTonight(city) : Promise.resolve(null)),
    [city, config.live],
  )

  function chooseSort(mode: SortMode) {
    if (mode === 'closest') near.locate()
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (mode === 'default') next.delete('sort')
        else next.set('sort', mode)
        return next
      },
      { replace: true },
    )
  }

  const deals = data?.deals ?? []
  const sorted = useMemo(() => sortDeals(deals, sort, near.position), [deals, sort, near.position])
  // Deals at one venue at the same time show as one card, so count them once.
  const sets = useMemo(() => groupOffers(deals), [deals])
  const liveCount = sets.filter((offers) => offers[0].live_now).length

  if (!config.live) {
    return (
      <div className="page tonight">
        <header className="tonight__header">
          <p className="tonight__date">{todayLabel()}</p>
          <h1 className="page__title">Tonight in {config.name}</h1>
        </header>
        <CityNotLive />
      </div>
    )
  }

  let dealsContent
  if (loading && !data) dealsContent = <CardSkeletons count={wide ? 6 : 3} />
  else if (error) dealsContent = <ErrorState message={error} onRetry={reload} />
  else if (deals.length === 0)
    dealsContent = (
      <Empty title="No deals here tonight yet.">
        <Link to="/week" className="btn btn--primary">
          See what's on this week
        </Link>
        <Link to="/add" className="btn">
          Know a deal? Add it
        </Link>
      </Empty>
    )
  else
    dealsContent = (
      <DealList
        deals={sorted}
        userPos={sort === 'closest' ? near.position : null}
        onHover={wide ? setHoveredVenue : undefined}
      />
    )

  return (
    <div className="page tonight">
      <header className="tonight__header">
        <p className="tonight__date">{todayLabel()}</p>
        <h1 className="page__title">Tonight in {config.name}</h1>
        {!loading && deals.length > 0 && (
          <p className="page__subtitle" aria-live="polite">
            {sets.length} {sets.length === 1 ? 'deal' : 'deals'} on tonight
            {liveCount > 0 && (
              <>
                {' · '}
                <span className="tonight__live">{liveCount} live now</span>
              </>
            )}
          </p>
        )}
      </header>

      <section className="tonight__deals" aria-labelledby="deals-title">
        <div className="section-head">
          <h2 id="deals-title" className="section-title">
            Tonight's deals
          </h2>
          {deals.length > 1 && (
            <div className="sort-control">
              <span className="sort-control__label" id="sort-label">
                Sort by
              </span>
              <div className="segmented" role="group" aria-labelledby="sort-label">
                {SORTS.map((s) => (
                  <button key={s.mode} type="button" aria-pressed={sort === s.mode} onClick={() => chooseSort(s.mode)}>
                    {s.mode === 'closest' && sort === 'closest' && near.status === 'locating' ? 'Finding you…' : s.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {sort === 'closest' && (near.status === 'denied' || near.status === 'unavailable') && (
          <p className="notice">
            {near.status === 'denied'
              ? "Location is turned off for this site, so we can't sort by distance."
              : "Couldn't find your location, so we can't sort by distance."}
          </p>
        )}
        {sort === 'closest' && near.status === 'on' && (
          <p className="muted tonight__hint">Your location stays on this device. It's never sent to us or to venues.</p>
        )}

        {data?.offline && (
          <p className="notice notice--info" role="status">
            {navigator.onLine ? "Couldn't reach the server." : "You're offline."} Showing deals saved at{' '}
            {formatTime(new Date(data.savedAt ?? Date.now()).toTimeString())}.
          </p>
        )}

        {dealsContent}
      </section>

      {deals.length > 0 && !error && (
        <section className="tonight__map" aria-labelledby="map-title">
          <div className="section-head">
            <h2 id="map-title" className="section-title">
              On the map
            </h2>
            <p className="muted">Tap a price to see the deal.</p>
          </div>
          <LazyDealsMap deals={sorted} center={config.center} zoom={config.zoom} highlightVenueId={hoveredVenue} />
        </section>
      )}
    </div>
  )
}
