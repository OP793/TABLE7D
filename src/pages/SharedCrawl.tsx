import { Link, useParams } from 'react-router'
import { LazyCrawlMap } from '../components/LazyCrawlMap'
import { Empty, ErrorState, Loading } from '../components/States'
import { api } from '../lib/api'
import { CITIES } from '../lib/cities'
import { formatPrice, formatTime, parseLocalDate } from '../lib/format'
import { useAsync } from '../lib/hooks'

/** A shared pub crawl (backend: pub_crawls with is_public). Anyone with the link can open it. */
export default function SharedCrawl() {
  const { id = '' } = useParams()
  const { data: crawl, error, loading, reload } = useAsync(() => api.getCrawl(id), [id])

  if (loading && crawl === undefined) return <Loading label="Loading the crawl…" />
  if (error) {
    return (
      <div className="page page--narrow">
        <ErrorState message={error} onRetry={reload} />
      </div>
    )
  }
  if (!crawl) {
    return (
      <div className="page page--narrow">
        <Empty title="This crawl isn't shared, or it no longer exists.">
          <Link to="/crawl" className="btn btn--primary">
            Plan your own
          </Link>
        </Empty>
      </div>
    )
  }

  const stops = crawl.stops.filter((s) => typeof s.lat === 'number' && typeof s.lng === 'number')
  const total = crawl.stops.reduce((sum, s) => sum + (s.price_pence ?? 0), 0)
  const night = crawl.night_date
    ? parseLocalDate(crawl.night_date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
    : ''

  return (
    <div className="page shared-crawl">
      <header>
        <p className="venue__eyebrow">Shared pub crawl</p>
        <h1 className="page__title">{crawl.title}</h1>
        <p className="page__subtitle">
          {night}
          {crawl.stops.length > 0 &&
            ` · ${formatTime(crawl.stops[0].arrive)}–${formatTime(crawl.stops[crawl.stops.length - 1].leave)}`}
          {total > 0 && ` · about ${formatPrice(total)}`}
        </p>
        {crawl.summary && <p>{crawl.summary}</p>}
      </header>

      <div className="crawl__layout">
        <section className="card">
          <ol className="route">
            {crawl.stops.map((stop) => (
              <li key={`${stop.order}-${stop.venue_id}`} className="route__stop">
                {stop.walk_minutes > 0 && <p className="route__walk">{stop.walk_minutes} min walk</p>}
                <span className="route__time">
                  {formatTime(stop.arrive)}–{formatTime(stop.leave)}
                </span>
                <p className="route__venue">
                  {stop.order}. {stop.venue_name}
                  {stop.area ? <span className="muted"> · {stop.area}</span> : null}
                </p>
                <p className="route__deal">
                  {stop.deal_id ? <Link to={`/deal/${stop.deal_id}`}>{stop.deal_title}</Link> : stop.deal_title}
                  {stop.price_pence !== null && <strong> {formatPrice(stop.price_pence)}</strong>}
                </p>
                {stop.note && <p className="muted">{stop.note}</p>}
              </li>
            ))}
          </ol>
          {crawl.safety_tips.length > 0 && (
            <ul className="crawl__tips">
              {crawl.safety_tips.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          )}
        </section>
        <aside>
          <LazyCrawlMap
            venues={[]}
            stops={stops.map((s) => ({ id: s.venue_id, name: s.venue_name, lat: s.lat as number, lng: s.lng as number }))}
            center={CITIES.newcastle.center}
            zoom={CITIES.newcastle.zoom}
            onToggle={() => {}}
            className="crawl__map"
          />
        </aside>
      </div>
    </div>
  )
}
