import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { CitySwitch } from '../components/CitySwitch'
import { DraftView } from '../components/DraftView'
import { LocationPicker } from '../components/LocationPicker'
import { Navigate } from 'react-router'
import { NoAccess } from '../components/StaffSignIn'
import { Empty, ErrorState, Loading } from '../components/States'
import { api, errorMessage } from '../lib/api'
import { CITIES, isCity } from '../lib/cities'
import { useAsync, useAuth } from '../lib/hooks'
import type { CitySlug, DraftDealRow, Venue, VenueRequest } from '../types/api'

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

const REJECT_REASONS = ['Not a real deal', 'Duplicate', 'Irresponsible promotion', 'Wrong venue', 'Expired']

function PosterImage({ path }: { path: string }) {
  const { data: url, loading } = useAsync(() => api.posterUrl(path), [path])
  if (loading) return <div className="skeleton review__poster" />
  if (!url) return <p className="notice">Poster image unavailable.</p>
  return (
    <a href={url} target="_blank" rel="noreferrer" className="review__poster-link">
      <img className="review__poster" src={url} alt="Submitted poster" />
    </a>
  )
}

type Action = 'idle' | 'confirm-override' | 'reject'

/** A draft's new venue: check the name, place the pin, then approving the deal adds it. */
function NewVenueEditor({ request, onSaved }: { request: VenueRequest; onSaved: () => void }) {
  const [name, setName] = useState(request.name)
  const [area, setArea] = useState(request.area ?? '')
  const [pin, setPin] = useState<[number, number] | null>(
    request.lat !== null && request.lng !== null ? [request.lat, request.lng] : null,
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const saved =
    name.trim() === request.name &&
    (area.trim() || null) === (request.area ?? null) &&
    pin?.[0] === (request.lat ?? undefined) &&
    pin?.[1] === (request.lng ?? undefined)

  async function save() {
    setBusy(true)
    setError(null)
    try {
      await api.updateVenueRequest(request.id, {
        name: name.trim(),
        area: area.trim() || null,
        lat: pin?.[0] ?? null,
        lng: pin?.[1] ?? null,
      })
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const config = CITIES[isCity(request.city_id) ? request.city_id : 'newcastle']
  return (
    <div className="review__venue review__venue--new">
      <p className="field__label">New venue: approving this deal adds it to the map</p>
      <div className="field">
        <label htmlFor={`req-name-${request.id}`}>Name</label>
        <input id={`req-name-${request.id}`} className="input" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} disabled={busy} />
      </div>
      <div className="field">
        <label htmlFor={`req-area-${request.id}`}>Area</label>
        <input
          id={`req-area-${request.id}`}
          className="input"
          list={`req-areas-${request.id}`}
          maxLength={60}
          value={area}
          onChange={(e) => setArea(e.target.value)}
          disabled={busy}
        />
        <datalist id={`req-areas-${request.id}`}>
          {config.areas.map((a) => (
            <option key={a} value={a} />
          ))}
        </datalist>
      </div>
      <div className="field">
        <span className="field__label">{pin ? 'Pin (tap the map to move it)' : 'Where is it? Tap the map'}</span>
        <LocationPicker center={pin ?? config.center} zoom={pin ? 17 : config.zoom} value={pin} onChange={setPin} />
      </div>
      {error && (
        <p className="notice notice--error" role="alert">
          {error}
        </p>
      )}
      {!saved && (
        <button type="button" className="btn" disabled={busy || name.trim().length < 2} onClick={() => void save()}>
          {busy ? 'Saving…' : 'Save venue details'}
        </button>
      )}
      {saved && !pin && <p className="muted">Place the pin and save before approving.</p>}
      <p className="muted">Already have this venue? Pick it below instead.</p>
    </div>
  )
}

/** "21:00:00" from the database, "21:00" for a time input. */
const hhmm = (time: string | null) => (time ?? '').slice(0, 5)

/** The days and times a draft runs. A deal can't go live without a day and a start time. */
function WhenEditor({ draft, onSaved }: { draft: DraftDealRow; onSaved: () => void }) {
  const [days, setDays] = useState<number[]>(draft.days_of_week ?? [])
  const [start, setStart] = useState(hhmm(draft.start_time))
  const [end, setEnd] = useState(hhmm(draft.end_time))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const saved =
    [...days].sort().join() === [...(draft.days_of_week ?? [])].sort().join() &&
    start === hhmm(draft.start_time) &&
    end === hhmm(draft.end_time)

  async function save() {
    setBusy(true)
    setError(null)
    try {
      await api.setDraftWhen(draft.id, {
        days_of_week: [...days].sort((a, b) => a - b),
        start_time: start || null,
        end_time: end || null,
      })
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="review__venue">
      <p className="field__label">When is it on? The poster didn't say, so add it before approving</p>
      <div className="chips" role="group" aria-label="Days">
        {DAYS.map((label, i) => {
          const day = i + 1
          const on = days.includes(day)
          return (
            <button
              key={day}
              type="button"
              className="chip"
              aria-pressed={on}
              disabled={busy}
              onClick={() => setDays((d) => (on ? d.filter((x) => x !== day) : [...d, day]))}
            >
              {label}
            </button>
          )
        })}
      </div>
      <div className="review__venue-row">
        <div className="field">
          <label htmlFor={`start-${draft.id}`}>Starts</label>
          <input id={`start-${draft.id}`} className="input" type="time" value={start} onChange={(e) => setStart(e.target.value)} disabled={busy} />
        </div>
        <div className="field">
          <label htmlFor={`end-${draft.id}`}>Ends (optional)</label>
          <input id={`end-${draft.id}`} className="input" type="time" value={end} onChange={(e) => setEnd(e.target.value)} disabled={busy} />
        </div>
      </div>
      {error && (
        <p className="notice notice--error" role="alert">
          {error}
        </p>
      )}
      {!saved && (
        <button type="button" className="btn" disabled={busy || days.length === 0 || !start} onClick={() => void save()}>
          {busy ? 'Saving…' : 'Save days and times'}
        </button>
      )}
    </div>
  )
}

function ReviewCard({
  draft,
  venueName,
  venues,
  onDone,
  onChanged,
}: {
  draft: DraftDealRow
  venueName: string | null
  venues: Venue[]
  onDone: (message: string) => void
  onChanged: () => void
}) {
  const [action, setAction] = useState<Action>('idle')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [venueChoice, setVenueChoice] = useState('')
  const flagged = (draft.compliance_flags ?? []).length > 0
  const needsWhen = !draft.start_time || (draft.days_of_week ?? []).length === 0
  // Keep the editor open after saving so a typo can still be fixed before approving.
  const [editWhen] = useState(needsWhen)
  const missing = [
    needsWhen && 'the days and a start time',
    !draft.venue_id && !draft.venue_request && 'a venue',
    !draft.venue_id && draft.venue_request && draft.venue_request.lat === null && `a map pin for ${draft.venue_request.name}`,
  ].filter(Boolean)

  // The backend won't approve a draft without a venue, so let admins set one first.
  async function setVenue() {
    if (!venueChoice) return
    setBusy(true)
    setError(null)
    try {
      await api.setDraftVenue(draft.id, venueChoice)
      onChanged()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function run(fn: () => Promise<void>, message: string) {
    setBusy(true)
    setError(null)
    try {
      await fn()
      onDone(message)
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  const submitted = new Date(draft.created_at).toLocaleString('en-GB', {
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })

  return (
    <article className="card review">
      <div className="review__media">
        <p className="review__meta">Submitted {submitted}</p>
        {draft.poster_path ? (
          <PosterImage path={draft.poster_path} />
        ) : draft.source_text ? (
          <blockquote className="review__source">{draft.source_text}</blockquote>
        ) : (
          <p className="notice">No poster or text attached.</p>
        )}
      </div>

      <div className="review__body">
      <DraftView draft={draft} venueName={venueName} />

      {editWhen && <WhenEditor draft={draft} onSaved={onChanged} />}

      {!draft.venue_id && draft.venue_request && (
        <NewVenueEditor key={draft.venue_request.id} request={draft.venue_request} onSaved={onChanged} />
      )}

      {!draft.venue_id && (
        <div className="review__venue">
          <label className="field__label" htmlFor={`venue-${draft.id}`}>
            {draft.venue_request ? 'Or use an existing venue' : 'Which venue is this?'}
          </label>
          <div className="review__venue-row">
            <select
              id={`venue-${draft.id}`}
              className="select"
              value={venueChoice}
              onChange={(e) => setVenueChoice(e.target.value)}
              disabled={busy}
            >
              <option value="">Choose a venue</option>
              {venues.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                  {v.area ? ` (${v.area})` : ''}
                </option>
              ))}
            </select>
            <button type="button" className="btn" disabled={busy || !venueChoice} onClick={() => void setVenue()}>
              Set venue
            </button>
          </div>
          {!draft.venue_request && <p className="muted">Not listed? Add it under "Add venue" first.</p>}
        </div>
      )}

      {error && (
        <p className="notice notice--error" role="alert">
          {error}
        </p>
      )}

      {missing.length > 0 && <p className="muted">Before approving, add {missing.join(' and ')}.</p>}

      {action === 'idle' && (
        <div className="review__actions">
          {flagged ? (
            <button type="button" className="btn" disabled={busy || missing.length > 0} onClick={() => setAction('confirm-override')}>
              Approve anyway…
            </button>
          ) : (
            <button
              type="button"
              className="btn btn--primary"
              disabled={busy || missing.length > 0}
              onClick={() => run(() => api.approveDeal(draft.id, false), `Approved: ${draft.title}`)}
            >
              Approve
            </button>
          )}
          <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => setAction('reject')}>
            Reject…
          </button>
        </div>
      )}

      {action === 'confirm-override' && (
        <div className="review__confirm" role="group" aria-label="Confirm approval">
          <p>
            This draft has {draft.compliance_flags.length}{' '}
            {draft.compliance_flags.length === 1 ? 'flag' : 'flags'}. Approve it anyway and publish it?
          </p>
          <div className="review__actions">
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => setAction('idle')}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn--primary"
              disabled={busy}
              onClick={() => run(() => api.approveDeal(draft.id, true), `Approved with override: ${draft.title}`)}
            >
              {busy ? 'Approving…' : 'Yes, approve anyway'}
            </button>
          </div>
        </div>
      )}

      {action === 'reject' && (
        <form
          className="review__confirm"
          onSubmit={(e) => {
            e.preventDefault()
            if (reason.trim()) void run(() => api.rejectDeal(draft.id, reason.trim()), `Rejected: ${draft.title}`)
          }}
        >
          <div className="chips review__reasons">
            {REJECT_REASONS.map((r) => (
              <button key={r} type="button" className="chip" aria-pressed={reason === r} onClick={() => setReason(r)}>
                {r}
              </button>
            ))}
          </div>
          <div className="field">
            <label htmlFor={`reason-${draft.id}`}>Reason</label>
            <input
              id={`reason-${draft.id}`}
              className="input"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Why is this rejected?"
              required
            />
          </div>
          <div className="review__actions">
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => setAction('idle')}>
              Cancel
            </button>
            <button type="submit" className="btn btn--secondary" disabled={busy || !reason.trim()}>
              {busy ? 'Rejecting…' : 'Reject'}
            </button>
          </div>
        </form>
      )}
      </div>
    </article>
  )
}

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
  const [tab, setTab] = useState<'queue' | 'venue'>('queue')
  const venues = useAsync(() => api.listVenues(), [])

  return (
    <div className="page admin">
      <header className="venue__header">
        <div>
          <p className="venue__eyebrow">Admin</p>
          <h1 className="venue__name">{tab === 'queue' ? 'Review queue' : 'Add a venue'}</h1>
        </div>
      </header>
      <div className="segmented" role="group" aria-label="Admin section">
        <button type="button" aria-pressed={tab === 'queue'} onClick={() => setTab('queue')}>
          Review queue
        </button>
        <button type="button" aria-pressed={tab === 'venue'} onClick={() => setTab('venue')}>
          Add venue
        </button>
      </div>
      {tab === 'queue' ? <ReviewQueue venues={venues.data ?? []} onVenuesChanged={venues.reload} /> : <CreateVenue onCreated={venues.reload} />}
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
