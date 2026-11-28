import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { CitySwitch } from '../components/CitySwitch'
import { DealList } from '../components/DealList'
import { CardSkeletons, Empty, ErrorState } from '../components/States'
import { getDealsForNight } from '../lib/api'
import { sortDeals } from '../lib/deals'
import { addDays, localDate, nightOf, parseLocalDate, shortDay } from '../lib/format'
import { useAsync } from '../lib/hooks'
import { getCity, setCity as storeCity } from '../lib/storage'
import type { CitySlug } from '../types/api'

export default function Week() {
  const [city, setCity] = useState<CitySlug>(getCity)
  const [params, setParams] = useSearchParams()

  const nights = useMemo(() => {
    const start = nightOf()
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(start, i)
      return { value: localDate(date), day: i === 0 ? 'Tonight' : shortDay(date), date: date.getDate() }
    })
  }, [])

  const requested = params.get('night')
  const night = nights.some((n) => n.value === requested) ? requested! : nights[0].value
  const { data, error, loading, reload } = useAsync(() => getDealsForNight(city, night), [city, night])
  const deals = useMemo(() => sortDeals(data?.deals ?? []), [data])

  const nightName = parseLocalDate(night).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })

  return (
    <div className="page">
      <header className="page__header">
        <div>
          <h1 className="page__title">This week</h1>
          <p className="page__subtitle">{nightName}</p>
        </div>
        <CitySwitch
          value={city}
          onChange={(next) => {
            storeCity(next)
            setCity(next)
          }}
        />
      </header>

      <div className="night-strip" role="group" aria-label="Night">
        {nights.map((n) => (
          <button
            key={n.value}
            type="button"
            className="night-strip__day"
            aria-pressed={n.value === night}
            onClick={() => setParams({ night: n.value }, { replace: true })}
          >
            <span className="night-strip__name">{n.day}</span>
            <span className="night-strip__date">{n.date}</span>
          </button>
        ))}
      </div>

      {data?.offline && <p className="notice notice--warn">{navigator.onLine ? "Couldn't reach the server." : "You're offline."} Showing the last deals we saved.</p>}

      {loading && !data ? (
        <CardSkeletons />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : deals.length === 0 ? (
        <Empty title="No deals listed for this night yet.">
          <Link to="/add" className="btn btn--primary">
            Add one?
          </Link>
        </Empty>
      ) : (
        <DealList deals={deals} />
      )}
    </div>
  )
}
