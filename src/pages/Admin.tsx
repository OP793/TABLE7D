import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { CitySwitch } from '../components/CitySwitch'
import { LocationPicker } from '../components/LocationPicker'
import { ReviewCard } from '../components/ReviewCard'
import { StatsPanel } from '../components/StatsPanel'
import { Navigate } from 'react-router'
import { NoAccess } from '../components/StaffSignIn'
import { Empty, ErrorState, Loading } from '../components/States'
import { api, errorMessage } from '../lib/api'
import { CITIES } from '../lib/cities'
import { useAsync, useAuth } from '../lib/hooks'
import type { CitySlug, Venue } from '../types/api'

function ReviewQueue({ venues, onVenuesChanged }: { venues: Venue[]; onVenuesChanged: () => void }) {
  const { data, error, loading, reload } = useAsync(() => api.listDrafts(), [])
  const [handled, setHandled] = useState<string[]>([])
  const [toast, setToast] = useState<string | null>(null)
  const names = useMemo(() => new Map(venues.map((v) => [v.id, v.name])), [venues])
  const drafts = (data ?? []).filter((d) => !handled.includes(d.id))

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(timer)
  }, [toast])

  if (loading && !data) return <Loading label="Loading the review queue…" />
  if (error) return <ErrorState message={error} onRetry={reload} />

  return (
    <div className="review-queue">
      <div className="review-queue__bar">
        <p>
          {drafts.length} {drafts.length === 1 ? 'draft' : 'drafts'} waiting
        </p>
        <button type="button" className="btn btn--small btn--ghost" onClick={reload}>
          Refresh
        </button>
      </div>
      {toast && (
        <p className="notice notice--success" role="status">
          {toast}
        </p>
      )}
      {drafts.length === 0 ? (
        <Empty title="Nothing to review. Nice." />
      ) : (
        drafts.map((draft) => (
          <ReviewCard
            key={draft.id}
            draft={draft}
            venueName={
              draft.venue_id
                ? (names.get(draft.venue_id) ?? 'Unknown venue')
                : draft.venue_request
                  ? `${draft.venue_request.name} (new)`
                  : null
            }
            venues={venues}
            onChanged={reload}
            onDone={(message) => {
              setHandled((h) => [...h, draft.id])
              setToast(message)
              // Approving a new venue links its other drafts and adds it to the venue list.
              if (draft.venue_request) {
                reload()
                onVenuesChanged()
              }
            }}
          />
        ))
      )}
    </div>
  )
}

function CreateVenue({ onCreated }: { onCreated: () => void }) {
  const [city, setCity] = useState<CitySlug>('newcastle')
  const [name, setName] = useState('')
  const [area, setArea] = useState(CITIES.newcastle.areas[0])
  const [position, setPosition] = useState<[number, number] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [created, setCreated] = useState<string | null>(null)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!position) return
    setBusy(true)
    setError(null)
    setCreated(null)
    try {
      const venue = await api.createVenue({ name: name.trim(), area: area.trim(), lat: position[0], lng: position[1], city })
      setCreated(`Added ${venue.name}.`)
      setName('')
      setPosition(null)
      onCreated()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="create-venue" onSubmit={onSubmit}>
      <div className="create-venue__map field">
        <span className="field__label">Location: click the map</span>
        <LocationPicker center={CITIES[city].center} zoom={CITIES[city].zoom} value={position} onChange={setPosition} />
        <p className="create-venue__coords">
          {position ? `${position[0].toFixed(5)}, ${position[1].toFixed(5)}` : 'No point chosen yet.'}
        </p>
      </div>
      <div className="create-venue__fields">
      <CitySwitch
        value={city}
        onChange={(next) => {
          setCity(next)
          setArea(CITIES[next].areas[0])
          setPosition(null)
        }}
      />
      <div className="field">
        <label htmlFor="venue-name">Name</label>
        <input id="venue-name" className="input" required value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="venue-area">Area</label>
        <input
          id="venue-area"
          className="input"
          list="area-options"
          required
          value={area}
          onChange={(e) => setArea(e.target.value)}
        />
        <datalist id="area-options">
          {CITIES[city].areas.map((a) => (
            <option key={a} value={a} />
          ))}
        </datalist>
      </div>
      {error && (
        <p className="notice notice--error" role="alert">
          {error}
        </p>
      )}
      {created && (
        <p className="notice notice--success" role="status">
          {created}
        </p>
      )}
      <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={busy || !position || !name.trim()}>
        {busy ? 'Adding…' : 'Add venue'}
      </button>
      </div>
    </form>
  )
}

function AdminHome() {
  const [tab, setTab] = useState<'queue' | 'venue' | 'stats'>('queue')
  const venues = useAsync(() => api.listVenues(), [])

  return (
    <div className="page admin">
      <header className="venue__header">
        <div>
          <p className="venue__eyebrow">Admin</p>
          <h1 className="venue__name">{tab === 'queue' ? 'Review queue' : tab === 'venue' ? 'Add a venue' : 'Stats'}</h1>
        </div>
      </header>
      <div className="segmented" role="group" aria-label="Admin section">
        <button type="button" aria-pressed={tab === 'queue'} onClick={() => setTab('queue')}>
          Review queue
        </button>
        <button type="button" aria-pressed={tab === 'venue'} onClick={() => setTab('venue')}>
          Add venue
        </button>
        <button type="button" aria-pressed={tab === 'stats'} onClick={() => setTab('stats')}>
          Stats
        </button>
      </div>
      {tab === 'queue' ? (
        <ReviewQueue venues={venues.data ?? []} onVenuesChanged={venues.reload} />
      ) : tab === 'venue' ? (
        <CreateVenue onCreated={venues.reload} />
      ) : (
        <StatsPanel />
      )}
    </div>
  )
}

export default function Admin() {
  const auth = useAuth()
  if (auth.loading) return <Loading />
  if (!auth.user || auth.user.isAnonymous) {
    return <Navigate to="/login?next=/admin" replace />
  }
  if (auth.profile?.role !== 'admin') return <NoAccess message="This account isn't an admin." />
  return <AdminHome />
}
