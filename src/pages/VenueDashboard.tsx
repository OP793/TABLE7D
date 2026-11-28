import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Keypad } from '../components/Keypad'
import { Navigate } from 'react-router'
import { NoAccess } from '../components/StaffSignIn'
import { Empty, ErrorState, Loading } from '../components/States'
import { api, errorMessage } from '../lib/api'
import { addDays, localDate, nightOf, parseLocalDate } from '../lib/format'
import { useAsync, useAuth } from '../lib/hooks'
import { getLastVenue, setLastVenue } from '../lib/storage'
import type { RedeemResult, Venue, VenueStatsRow } from '../types/api'

/** Tonight's check-in count: venue_stats + Realtime inserts, with polling as a fallback. */
function useTonightCount(venueId: string) {
  const [count, setCount] = useState<number | null>(null)
  const [pulse, setPulse] = useState(0)
  const [live, setLive] = useState(false)
  const lastEventAt = useRef(0)
  const lastBumpAt = useRef(0)
  const night = localDate(nightOf())

  const refresh = useCallback(async () => {
    try {
      const rows = await api.venueStats(venueId, night, night)
      const fetched = rows.find((r) => r.night === night)?.checkins ?? 0
      // Just after a live bump the totals may lag, so don't step backwards then.
      // Otherwise the server total wins, which also corrects any drift.
      const recent = Date.now() - lastBumpAt.current < 5000
      setCount((current) => (current !== null && recent ? Math.max(current, fetched) : fetched))
    } catch {
      /* keep the last number */
    }
  }, [venueId, night])

  const bump = useCallback(() => {
    lastBumpAt.current = Date.now()
    setCount((c) => (c ?? 0) + 1)
    setPulse((p) => p + 1)
  }, [])

  useEffect(() => {
    setCount(null)
    void refresh()
    let reconcile = 0
    const off = api.watchVenueCheckins(
      venueId,
      () => {
        lastEventAt.current = Date.now()
        bump()
        window.clearTimeout(reconcile)
        reconcile = window.setTimeout(() => void refresh(), 1500)
      },
      setLive,
    )
    const poll = window.setInterval(() => void refresh(), 20_000)
    return () => {
      off()
      window.clearInterval(poll)
      window.clearTimeout(reconcile)
    }
  }, [venueId, refresh, bump])

  /** After a redeem on this device: if no Realtime event shows up, count it ourselves. */
  const afterLocalRedeem = useCallback((startedAt: number) => {
    window.setTimeout(() => {
      if (lastEventAt.current < startedAt) {
        bump()
        void refresh()
      }
    }, 2500)
  }, [bump, refresh])

  return { count, pulse, live, afterLocalRedeem }
}

function nightLabel(night: string): string {
  return parseLocalDate(night).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
}

function StatsTable({ venueId, refreshKey }: { venueId: string; refreshKey: number }) {
  const to = localDate(nightOf())
  const from = localDate(addDays(nightOf(), -13))
  const { data, error, loading, reload } = useAsync(() => api.venueStats(venueId, from, to), [venueId, from, to, refreshKey])
  const rows = useMemo(() => [...(data ?? [])].sort((a, b) => b.night.localeCompare(a.night)), [data])
  const totals = rows.reduce(
    (t, r) => ({ views: t.views + r.views, saves: t.saves + r.saves, checkins: t.checkins + r.checkins }),
    { views: 0, saves: 0, checkins: 0 },
  )

  if (loading && !data) return <Loading label="Loading stats…" />
  if (error) return <ErrorState message={error} onRetry={reload} />
  if (rows.length === 0) return <Empty title="No stats yet." />

  return (
    <div className="stats">
      <table className="stats__table">
        <caption className="visually-hidden">Last 14 nights</caption>
        <thead>
          <tr>
            <th scope="col">Night</th>
            <th scope="col">Views</th>
            <th scope="col">Saves</th>
            <th scope="col">Check-ins</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r: VenueStatsRow) => (
            <tr key={r.night} className={r.night === to ? 'stats__tonight' : undefined}>
              <th scope="row">{r.night === to ? 'Tonight' : nightLabel(r.night)}</th>
              <td>{r.views}</td>
              <td>{r.saves}</td>
              <td>{r.checkins}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">14 nights</th>
            <td>{totals.views}</td>
            <td>{totals.saves}</td>
            <td>{totals.checkins}</td>
          </tr>
        </tfoot>
      </table>
      <p className="stats__note">Totals only. You never see who viewed or checked in.</p>
    </div>
  )
}

function Dashboard({ venues }: { venues: Venue[] }) {
  const [venueId, setVenueId] = useState(() => {
    const last = getLastVenue()
    return venues.some((v) => v.id === last) ? last! : venues[0].id
  })
  const venue = venues.find((v) => v.id === venueId) ?? venues[0]
  const { count, pulse, live, afterLocalRedeem } = useTonightCount(venue.id)

  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<RedeemResult | null>(null)
  const [statsKey, setStatsKey] = useState(0)
  const clearTimer = useRef(0)

  useEffect(() => () => window.clearTimeout(clearTimer.current), [])

  async function redeem(value: string) {
    setBusy(true)
    setResult(null)
    window.clearTimeout(clearTimer.current)
    const startedAt = Date.now()
    let outcome: RedeemResult
    try {
      outcome = await api.redeemCheckin(venue.id, value)
    } catch (err) {
      outcome = { ok: false, message: errorMessage(err) }
    }
    setBusy(false)
    setResult(outcome)
    setCode('')
    if (outcome.ok) {
      navigator.vibrate?.(80)
      afterLocalRedeem(startedAt)
      setStatsKey((k) => k + 1)
    }
    clearTimer.current = window.setTimeout(() => setResult(null), outcome.ok ? 6000 : 8000)
  }

  return (
    <div className="page venue">
      <header className="venue__header">
        <div>
          <p className="venue__eyebrow">Venue dashboard</p>
          {venues.length > 1 ? (
            <select
              className="select venue__picker"
              value={venue.id}
              aria-label="Venue"
              onChange={(e) => {
                setVenueId(e.target.value)
                setLastVenue(e.target.value)
                setResult(null)
              }}
            >
              {venues.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          ) : (
            <h1 className="venue__name">{venue.name}</h1>
          )}
        </div>
      </header>

      <div className="venue__grid">
      <div className="venue__col">
      <section className="counter card" aria-live="polite">
        <p className="counter__label">
          Check-ins tonight
          <span className={live ? 'counter__status counter__status--live' : 'counter__status'}>
            {live ? 'Live' : 'Updating…'}
          </span>
        </p>
        <p key={pulse} className={pulse > 0 ? 'counter__value counter__value--pulse' : 'counter__value'}>
          {count ?? '–'}
        </p>
      </section>

      <section className="card redeem">
        <h2 className="redeem__title">Enter a customer's code</h2>
        <Keypad value={code} onChange={setCode} onComplete={(v) => void redeem(v)} disabled={busy} />
        <div className="redeem__result" aria-live="assertive">
          {busy && <p className="notice">Checking…</p>}
          {result?.ok && (
            <p className="redeem__ok" role="status">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              <span>
                <strong>Code accepted</strong>
                {result.dealTitle}
              </span>
            </p>
          )}
          {result && !result.ok && (
            <p className="redeem__fail" role="alert">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              <span>
                <strong>Not accepted</strong>
                {result.message}
              </span>
            </p>
          )}
        </div>
      </section>
      </div>

      <section className="venue__stats">
        <h2>Last 14 nights</h2>
        <StatsTable venueId={venue.id} refreshKey={statsKey} />
      </section>
      </div>
    </div>
  )
}

export default function VenueDashboard() {
  const auth = useAuth()
  const isStaff = auth.profile?.role === 'staff' || auth.profile?.role === 'admin'
  const venues = useAsync(() => (isStaff ? api.myVenues() : Promise.resolve([])), [auth.user?.id, isStaff])

  if (auth.loading) return <Loading />
  if (!auth.user || auth.user.isAnonymous) {
    return <Navigate to="/login?next=/venue" replace />
  }
  if (!isStaff) return <NoAccess message="This account isn't set up as venue staff." />
  if (venues.loading) return <Loading label="Loading your venues…" />
  if (venues.error) return <ErrorState message={venues.error} onRetry={venues.reload} />
  if (!venues.data?.length) return <NoAccess message="Your account isn't linked to a venue yet." />
  return <Dashboard venues={venues.data} />
}
