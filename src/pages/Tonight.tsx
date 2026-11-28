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
import { useAsync } from '../lib/hooks'
import { getCity, getViewMode, setCity as storeCity, setViewMode } from '../lib/storage'
import type { CitySlug, DealCategory } from '../types/api'

const CATEGORIES = Object.keys(CATEGORY_LABELS) as DealCategory[]

function todayLabel(): string {
  return new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
}

export default function Tonight() {
  const [city, setCity] = useState<CitySlug>(getCity)
  const [params, setParams] = useSearchParams()
  const view = params.get('view') === 'list' ? 'list' : params.get('view') === 'map' ? 'map' : getViewMode()
  const area = params.get('area')
  const category = (CATEGORIES as string[]).includes(params.get('cat') ?? '') ? (params.get('cat') as DealCategory) : null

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

  return (
    <div className="page tonight">
      <header className="page__header">
        <div>
          <h1 className="page__title">Tonight</h1>
          <p className="page__subtitle">{todayLabel()}</p>
        </div>
        <CitySwitch value={city} onChange={changeCity} />
      </header>

      <div className="toolbar">
        <div className="segmented" role="group" aria-label="View">
          <button type="button" aria-pressed={view === 'map'} onClick={() => changeView('map')}>
            Map
          </button>
          <button type="button" aria-pressed={view === 'list'} onClick={() => changeView('list')}>
            List
          </button>
        </div>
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
      {(near.status === 'denied' || near.status === 'unavailable') && (
        <p className="notice">
          {near.status === 'denied'
            ? "Location is turned off for this site. You can still browse by area."
            : "Couldn't find your location. You can still browse by area."}
        </p>
      )}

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

      {data?.offline && (
        <p className="notice notice--warn" role="status">
          {navigator.onLine ? "Couldn't reach the server." : "You're offline."} Showing deals saved at {formatTime(new Date(data.savedAt ?? Date.now()).toTimeString())}.
        </p>
      )}

      {loading && !data ? (
        view === 'map' ? <div className="skeleton deals-map" /> : <CardSkeletons />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <>
          {deals.length > 0 && (
            <p className="tonight__count" aria-live="polite">
              {filtered.length} {filtered.length === 1 ? 'deal' : 'deals'}
              {liveCount > 0 && <> · <span className="tonight__live">{liveCount} live now</span></>}
            </p>
          )}
          {view === 'map' && (
            <LazyDealsMap deals={filtered} center={CITIES[city].center} zoom={CITIES[city].zoom} userPos={near.position} />
          )}
          {deals.length === 0 ? (
            <Empty title="No deals here tonight yet.">
              <Link to="/add" className="btn btn--primary">
                Add one?
              </Link>
            </Empty>
          ) : filtered.length === 0 ? (
            <Empty title="No deals match these filters.">
              <button
                type="button"
                className="btn"
                onClick={() => setParams(view ? { view } : {}, { replace: true })}
                disabled={!filtersOn}
              >
                Clear filters
              </button>
            </Empty>
          ) : (
            view === 'list' && <DealList deals={filtered} userPos={near.position} />
          )}
        </>
      )}
    </div>
  )
}
