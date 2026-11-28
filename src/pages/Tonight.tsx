import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { CityNotLive } from '../components/CityNotLive'
import { DealList } from '../components/DealList'
import { LazyDealsMap } from '../components/LazyDealsMap'
import { CardSkeletons, Empty, ErrorState } from '../components/States'
import { getDealsTonight } from '../lib/api'
import { CITIES } from '../lib/cities'
import { useCity } from '../lib/city'
import { matchesWhat, matchesWhere, sortDeals, useNearMe, type SortMode } from '../lib/deals'
import { formatTime } from '../lib/format'
import { useAsync, useMediaQuery, WIDE } from '../lib/hooks'
import { getViewMode, setViewMode } from '../lib/storage'

const WHAT_CHIPS = ['Drinks', 'Food', 'Cocktails', 'Pints', 'Entry']

function todayLabel(): string {
  return new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
}

interface SearchBoxProps {
  id: string
  label: string
  placeholder: string
  value: string
  chips: string[]
  onChange: (value: string) => void
}

function SearchBox({ id, label, placeholder, value, chips, onChange }: SearchBoxProps) {
  return (
    <div className="search-box">
      <label htmlFor={id} className="search-box__label">
        {label}
      </label>
      <input
        id={id}
        className="search-box__input"
        type="search"
        placeholder={placeholder}
        value={value}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
      />
      <div className="chips" role="group" aria-label={`${label} suggestions`}>
        {chips.map((chip) => {
          const on = value.trim().toLowerCase() === chip.toLowerCase()
          return (
            <button key={chip} type="button" className="chip" aria-pressed={on} onClick={() => onChange(on ? '' : chip)}>
              {chip}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export default function Tonight() {
  const wide = useMediaQuery(WIDE)
  const { city } = useCity()
  const config = CITIES[city]
  const [params, setParams] = useSearchParams()
  const view = params.get('view') === 'list' ? 'list' : params.get('view') === 'map' ? 'map' : getViewMode()
  const where = params.get('where') ?? ''
  const what = params.get('what') ?? ''
  const sort: SortMode = params.get('sort') === 'closest' ? 'closest' : params.get('sort') === 'best' ? 'best' : 'default'
  const [hoveredVenue, setHoveredVenue] = useState<string | null>(null)

  const near = useNearMe()
  const { data, error, loading, reload } = useAsync(
    () => (config.live ? getDealsTonight(city) : Promise.resolve(null)),
    [city, config.live],
  )

  function setParam(key: string, value: string | null) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (!value) next.delete(key)
        else next.set(key, value)
        return next
      },
      { replace: true },
    )
  }

  function changeView(next: 'map' | 'list') {
    setViewMode(next)
    setParam('view', next)
  }

  function toggleSort(mode: SortMode) {
    if (sort === mode) return setParam('sort', null)
    if (mode === 'closest') near.locate()
    setParam('sort', mode)
  }

  const deals = data?.deals ?? []
  const filtered = useMemo(
    () =>
      sortDeals(
        deals.filter((d) => matchesWhere(d, where) && matchesWhat(d, what)),
        sort,
        near.position,
      ),
    [deals, where, what, sort, near.position],
  )
  const liveCount = filtered.filter((d) => d.live_now).length
  const filtersOn = Boolean(where || what)
  const distanceFrom = sort === 'closest' ? near.position : null

  if (!config.live) {
    return (
      <div className="page tonight">
        <header className="tonight__header">
          <div>
            <h1 className="page__title">Tonight in {config.name}</h1>
            <p className="page__subtitle">{todayLabel()}</p>
          </div>
        </header>
        <CityNotLive />
      </div>
    )
  }

  const map = (
    <LazyDealsMap deals={filtered} center={config.center} zoom={config.zoom} highlightVenueId={hoveredVenue} />
  )

  let listContent
  if (loading && !data) listContent = <CardSkeletons count={wide ? 4 : 3} />
  else if (error) listContent = <ErrorState message={error} onRetry={reload} />
  else if (deals.length === 0)
    listContent = (
      <Empty title="No deals here tonight yet.">
        <Link to="/week" className="btn btn--primary">
          See this week
        </Link>
      </Empty>
    )
  else if (filtered.length === 0)
    listContent = (
      <Empty title="Nothing matches that search.">
        <button
          type="button"
          className="btn"
          disabled={!filtersOn}
          onClick={() => {
            setParam('where', null)
            setParam('what', null)
          }}
        >
          Clear search
        </button>
      </Empty>
    )
  else
    listContent = (
      <DealList deals={filtered} userPos={distanceFrom} layout="stack" onHover={wide ? setHoveredVenue : undefined} />
    )

  const showList = wide || view === 'list'
  const showMap = wide || view === 'map'

  return (
    <div className="page tonight">
      <header className="tonight__header">
        <div>
          <h1 className="page__title">Tonight in {config.name}</h1>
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
      </header>

      <div className="search">
        <SearchBox
          id="where"
          label="Where?"
          placeholder="Area or venue"
          value={where}
          chips={config.areas}
          onChange={(v) => setParam('where', v)}
        />
        <SearchBox
          id="what"
          label="Food or drink?"
          placeholder="e.g. cocktails, pizza"
          value={what}
          chips={WHAT_CHIPS}
          onChange={(v) => setParam('what', v)}
        />
      </div>

      <div className="sort-buttons" role="group" aria-label="Sort">
        <button
          type="button"
          className="btn btn--lg sort-button"
          aria-pressed={sort === 'closest'}
          onClick={() => toggleSort('closest')}
        >
          {sort === 'closest' && near.status === 'locating' ? 'Finding you…' : 'Closest to me'}
        </button>
        <button
          type="button"
          className="btn btn--lg sort-button"
          aria-pressed={sort === 'best'}
          onClick={() => toggleSort('best')}
        >
          Best deals
        </button>
      </div>

      {sort === 'closest' && (near.status === 'denied' || near.status === 'unavailable') && (
        <p className="notice">
          {near.status === 'denied'
            ? "Location is turned off for this site, so we can't sort by distance. You can still search by area."
            : "Couldn't find your location. You can still search by area."}
        </p>
      )}

      {data?.offline && (
        <p className="notice notice--info" role="status">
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
