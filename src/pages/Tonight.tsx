import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { CitySwitch } from '../components/CitySwitch'
import { DealList } from '../components/DealList'
import { LazyDealsMap } from '../components/LazyDealsMap'
import { CardSkeletons, Empty, ErrorState } from '../components/States'
import { getDealsTonight } from '../lib/api'
import { CITIES } from '../lib/cities'
import { sortDeals, useNearMe } from '../lib/deals'
import { CATEGORY_LABELS, formatTime } from '../lib/format'
import { useAsync, useMediaQuery, WIDE } from '../lib/hooks'
import { getCity, getViewMode, setCity as storeCity, setViewMode } from '../lib/storage'
import type { CitySlug, DealCategory } from '../types/api'

const CATEGORIES = Object.keys(CATEGORY_LABELS) as DealCategory[]

function todayLabel(): string {
  return new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
}

export default function Tonight() {
  const wide = useMediaQuery(WIDE)
  const [city, setCity] = useState<CitySlug>(getCity)
  const [params, setParams] = useSearchParams()
  const view = params.get('view') === 'list' ? 'list' : params.get('view') === 'map' ? 'map' : getViewMode()
  const area = params.get('area')
  const category = (CATEGORIES as string[]).includes(params.get('cat') ?? '') ? (params.get('cat') as DealCategory) : null
  const [hoveredVenue, setHoveredVenue] = useState<string | null>(null)

  const near = useNearMe()
  const { data, error, loading, reload } = useAsync(() => getDealsTonight(city), [city])

  function setParam(key: string, value: string | null) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value === null) next.delete(key)
        else next.set(key, value)
        return next
      },
      { replace: true },
    )
  }

  function changeCity(next: CitySlug) {
    storeCity(next)
    setCity(next)
    setParam('area', null)
  }

  function changeView(next: 'map' | 'list') {
    setViewMode(next)
    setParam('view', next)
  }

  const deals = data?.deals ?? []
  const areas = useMemo(() => {
    const found = new Set(deals.map((d) => d.area))
    const ordered = [...CITIES[city].areas, ...[...found].filter((a) => !CITIES[city].areas.includes(a)).sort()]
    return ordered.map((name) => ({ name, count: deals.filter((d) => d.area === name).length }))
  }, [deals, city])

  const filtered = useMemo(
    () =>
      sortDeals(
        deals.filter((d) => (!area || d.area === area) && (!category || d.category === category)),
        near.position,
      ),
    [deals, area, category, near.position],
  )
  const liveCount = filtered.filter((d) => d.live_now).length
  const filtersOn = Boolean(area || category)

  // On wide screens the list and map sit side by side; on phones you pick one.
  const showList = wide || view === 'list'
  const showMap = wide || view === 'map'

  const map = (
    <LazyDealsMap
      deals={filtered}
      center={CITIES[city].center}
      zoom={CITIES[city].zoom}
      userPos={near.position}
      highlightVenueId={hoveredVenue}
    />
  )

  let listContent
  if (loading && !data) listContent = <CardSkeletons count={wide ? 4 : 3} />
  else if (error) listContent = <ErrorState message={error} onRetry={reload} />
  else if (deals.length === 0)
    listContent = (
      <Empty title="No deals here tonight yet.">
        <Link to="/add" className="btn btn--primary">
          Add one?
        </Link>
      </Empty>
    )
  else if (filtered.length === 0)
    listContent = (
      <Empty title="No deals match these filters.">
        <button
          type="button"
          className="btn"
          onClick={() => setParams(params.get('view') ? { view } : {}, { replace: true })}
          disabled={!filtersOn}
        >
          Clear filters
        </button>
      </Empty>
    )
  else listContent = <DealList deals={filtered} userPos={near.position} layout="stack" onHover={wide ? setHoveredVenue : undefined} />

  return (
    <div className="page tonight">
      <header className="tonight__header">
        <div>
          <h1 className="page__title">Tonight in {CITIES[city].name}</h1>
          <p className="page__subtitle" aria-live="polite">
            {todayLabel()}
            {!loading && deals.length > 0 && (
              <>
                {' · '}
                {filtered.length} {filtered.length === 1 ? 'deal' : 'deals'}
                {liveCount > 0 && (
                  <>
                    {' · '}
                    <span className="tonight__live">{liveCount} live now</span>
                  </>
                )}
              </>
            )}
          </p>
        </div>
        <div className="tonight__controls">
          <CitySwitch value={city} onChange={changeCity} />
          {!wide && (
            <div className="segmented" role="group" aria-label="View">
              <button type="button" aria-pressed={view === 'map'} onClick={() => changeView('map')}>
                Map
              </button>
              <button type="button" aria-pressed={view === 'list'} onClick={() => changeView('list')}>
                List
              </button>
            </div>
          )}
          <button
            type="button"
            className="chip near-me"
            aria-pressed={near.status === 'on'}
            onClick={near.toggle}
            disabled={near.status === 'locating'}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18">
              <path d="M12 2 4 20l8-4 8 4-8-18Z" fill="currentColor" transform="rotate(45 12 12)" />
            </svg>
            {near.status === 'locating' ? 'Finding you…' : 'Near me'}
          </button>
        </div>
      </header>

      {(near.status === 'denied' || near.status === 'unavailable') && (
        <p className="notice">
          {near.status === 'denied'
            ? 'Location is turned off for this site. You can still browse by area.'
            : "Couldn't find your location. You can still browse by area."}
        </p>
      )}

      <div className="filters">
        <div className="chips" role="group" aria-label="Area">
          <button type="button" className="chip" aria-pressed={!area} onClick={() => setParam('area', null)}>
            All areas
          </button>
          {areas.map((a) => (
            <button
              key={a.name}
              type="button"
              className="chip"
              aria-pressed={area === a.name}
              onClick={() => setParam('area', area === a.name ? null : a.name)}
            >
              {a.name}
              {!loading && <span className="chip__count">{a.count}</span>}
            </button>
          ))}
        </div>
        <div className="chips" role="group" aria-label="Category">
          <button type="button" className="chip" aria-pressed={!category} onClick={() => setParam('cat', null)}>
            Everything
          </button>
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              className="chip"
              aria-pressed={category === c}
              onClick={() => setParam('cat', category === c ? null : c)}
            >
              {CATEGORY_LABELS[c]}
            </button>
          ))}
        </div>
      </div>

      {data?.offline && (
        <p className="notice notice--warn" role="status">
          {navigator.onLine ? "Couldn't reach the server." : "You're offline."} Showing deals saved at{' '}
          {formatTime(new Date(data.savedAt ?? Date.now()).toTimeString())}.
        </p>
      )}

      <div className={wide ? 'tonight__body tonight__body--split' : 'tonight__body'}>
        {showList && <section className="tonight__list">{listContent}</section>}
        {showMap && (
          <aside className="tonight__map" aria-label="Map of tonight's deals">
            {!wide && error ? listContent : map}
            {!wide && !error && !(loading && !data) && filtered.length === 0 && listContent}
          </aside>
        )}
      </div>
    </div>
  )
}
