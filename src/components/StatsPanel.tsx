import { useState } from 'react'
import { api } from '../lib/api'
import { CITIES, isCity } from '../lib/cities'
import { useAsync } from '../lib/hooks'
import type { AdminStats } from '../types/api'
import { ErrorState, Loading } from './States'

const RANGES = [7, 14, 30]

const n = (value: number) => value.toLocaleString('en-GB')
const cityName = (id: string) => (isCity(id) ? CITIES[id].name : id)

/** "Mon 30" for a column label, "Monday 30 November" for a tooltip. */
function dayLabel(day: string, long = false): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(
    'en-GB',
    long ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'short', day: 'numeric' },
  )
}

function Tile({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="stat-tile">
      <span className="stat-tile__label">{label}</span>
      <span className="stat-tile__value">{n(value)}</span>
      {note && <span className="stat-tile__note">{note}</span>}
    </div>
  )
}

/** Columns: people active each day. Hover or tap a column for that day's numbers. */
function ActiveChart({ daily }: { daily: AdminStats['daily'] }) {
  const [focus, setFocus] = useState<number | null>(null)
  const max = Math.max(1, ...daily.map((d) => d.active_people))
  // Label the axis sparsely so labels never collide: about six across.
  const every = Math.ceil(daily.length / 6)
  const shown = focus ?? daily.length - 1
  const day = daily[shown]

  return (
    <figure className="stats-chart">
      <figcaption className="stats-chart__head">
        <span className="stats-chart__title">People active each day</span>
        {day && (
          <span className="stats-chart__readout" aria-live="polite">
            {dayLabel(day.day, true)}: <strong>{n(day.active_people)} active</strong> · {n(day.new_people)} new ·{' '}
            {n(day.views)} views · {n(day.checkins)} check-ins
          </span>
        )}
      </figcaption>
      <div className="stats-chart__plot" style={{ gridTemplateColumns: `repeat(${daily.length}, minmax(0, 1fr))` }} onMouseLeave={() => setFocus(null)}>
        {daily.map((d, i) => (
          <button
            key={d.day}
            type="button"
            className={i === shown ? 'stats-chart__col is-focus' : 'stats-chart__col'}
            aria-label={`${dayLabel(d.day, true)}: ${d.active_people} people active, ${d.new_people} new`}
            onMouseEnter={() => setFocus(i)}
            onFocus={() => setFocus(i)}
            onClick={() => setFocus(i)}
          >
            <span className="stats-chart__bar" style={{ height: `${(d.active_people / max) * 100}%` }} />
          </button>
        ))}
      </div>
      <div className="stats-chart__axis" style={{ gridTemplateColumns: `repeat(${daily.length}, minmax(0, 1fr))` }} aria-hidden="true">
        {daily.map((d, i) => (
          <span key={d.day}>{(daily.length - 1 - i) % every === 0 ? dayLabel(d.day) : ''}</span>
        ))}
      </div>
    </figure>
  )
}

/** Admin Stats tab: how many people use the site and what they do, from the app's own records. */
export function StatsPanel() {
  const [days, setDays] = useState(14)
  const { data, error, loading, reload } = useAsync(() => api.adminStats(days), [days])

  return (
    <div className="stats">
      <div className="review-queue__bar">
        <div className="segmented" role="group" aria-label="Days shown">
          {RANGES.map((r) => (
            <button key={r} type="button" aria-pressed={days === r} onClick={() => setDays(r)}>
              {r} days
            </button>
          ))}
        </div>
        <button type="button" className="btn btn--small btn--ghost" onClick={reload}>
          Refresh
        </button>
      </div>

      {loading && !data ? (
        <Loading label="Counting…" />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : data ? (
        <>
          <div className="stat-tiles">
            <Tile label="People" value={data.totals.people} note={`${n(data.totals.new_today)} new today · ${n(data.totals.new_7d)} this week`} />
            <Tile label="Active this week" value={data.totals.active_7d} note="did anything in 7 days" />
            <Tile label="Deal views this week" value={data.totals.views_7d} note={`${n(data.totals.views)} all time`} />
            <Tile label="Check-ins" value={data.totals.checkins} note={`${n(data.totals.redeemed)} redeemed at the bar`} />
            <Tile label="Posters scanned" value={data.totals.scans} />
            <Tile label="Pub crawls planned" value={data.totals.crawls} />
          </div>

          <ActiveChart daily={data.daily} />

          <p className="muted stats__note">
            People are guests and email accounts, not admins or venue staff. Someone who only browses counts in views
            but not as a person: a guest account starts when they first check in, scan or plan a crawl.
          </p>

          <section className="stats__section">
            <h2 className="section-title">Day by day</h2>
            <div className="stats__table-wrap">
              <table className="stats__table">
                <thead>
                  <tr>
                    <th scope="col">Day</th>
                    <th scope="col">Active</th>
                    <th scope="col">New</th>
                    <th scope="col">Views</th>
                    <th scope="col">Check-ins</th>
                    <th scope="col">Scans</th>
                    <th scope="col">Crawls</th>
                  </tr>
                </thead>
                <tbody>
                  {[...data.daily].reverse().map((d) => (
                    <tr key={d.day}>
                      <th scope="row">{dayLabel(d.day)}</th>
                      <td>{n(d.active_people)}</td>
                      <td>{n(d.new_people)}</td>
                      <td>{n(d.views)}</td>
                      <td>{n(d.checkins)}</td>
                      <td>{n(d.scans)}</td>
                      <td>{n(d.crawls)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="stats__section">
            <h2 className="section-title">Most viewed deals this week</h2>
            {data.top_deals.length === 0 ? (
              <p className="muted">No views this week yet.</p>
            ) : (
              <div className="stats__table-wrap">
                <table className="stats__table">
                  <thead>
                    <tr>
                      <th scope="col">Deal</th>
                      <th scope="col">Views</th>
                      <th scope="col">Check-ins</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.top_deals.map((t) => (
                      <tr key={t.deal_id}>
                        <th scope="row">
                          {t.title}
                          <span className="stats__sub">
                            {t.venue} · {cityName(t.city)}
                          </span>
                        </th>
                        <td>{n(t.views)}</td>
                        <td>{n(t.checkins)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {data.cities.length > 0 && (
            <section className="stats__section">
              <h2 className="section-title">Views by city this week</h2>
              <ul className="stats__cities">
                {data.cities.map((c) => (
                  <li key={c.city}>
                    <span>{cityName(c.city)}</span>
                    <strong>{n(c.views_7d)}</strong>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : null}
    </div>
  )
}
