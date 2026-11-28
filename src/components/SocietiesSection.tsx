import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { api, errorMessage, registerSociety } from '../lib/api'
import { CITIES } from '../lib/cities'
import { useCity } from '../lib/city'
import { formatTime } from '../lib/format'
import { useAsync, useAuth } from '../lib/hooks'
import type { MySociety, SocietyEvent } from '../types/api'
import { CityNotLive } from './CityNotLive'
import { Empty, ErrorState, Loading } from './States'

function when(event: SocietyEvent): string {
  const start = new Date(event.starts_at)
  const day = start.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
  const from = formatTime(start.toTimeString())
  if (!event.ends_at) return `${day}, ${from}`
  const end = new Date(event.ends_at)
  const sameDay = end.toDateString() === start.toDateString()
  const to = sameDay ? formatTime(end.toTimeString()) : end.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
  return `${day}, ${from}–${to}`
}

/** Every word of the search must appear in the society, event, venue, area or description. */
function matchesSearch(event: SocietyEvent, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const haystack = [
    event.society_name,
    event.title,
    event.venue_name,
    event.area,
    event.meeting_point,
    event.description,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return words.every((word) => haystack.includes(word))
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" strokeLinecap="round" />
    </svg>
  )
}

function SocietySearch({
  query,
  onChange,
  societies,
}: {
  query: string
  onChange: (value: string) => void
  societies: string[]
}) {
  return (
    <div className="society-search">
      <label htmlFor="society-search" className="visually-hidden">
        Search societies
      </label>
      <div className="search-field">
        <SearchIcon />
        <input
          id="society-search"
          className="search-field__input"
          type="search"
          placeholder="Search societies, events or venues"
          autoComplete="off"
          enterKeyHint="search"
          value={query}
          onChange={(e) => onChange(e.target.value)}
        />
        {query && (
          <button type="button" className="search-field__clear" aria-label="Clear search" onClick={() => onChange('')}>
            ×
          </button>
        )}
      </div>
      {societies.length > 1 && (
        <div className="chips" role="group" aria-label="Show one society">
          {societies.map((name) => {
            const on = query.trim().toLowerCase() === name.toLowerCase()
            return (
              <button key={name} type="button" className="chip" aria-pressed={on} onClick={() => onChange(on ? '' : name)}>
                {name}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function EventCard({ event }: { event: SocietyEvent }) {
  const where = [event.venue_name, event.area].filter(Boolean).join(', ') || event.meeting_point
  return (
    <article className={event.status === 'cancelled' ? 'card society-event society-event--cancelled' : 'card society-event'}>
      <div className="society-event__top">
        <span className="society-event__society">{event.society_name}</span>
        {event.society_verified && <span className="badge badge--muted">Verified</span>}
        {event.status === 'cancelled' && <span className="badge badge--muted">Cancelled</span>}
      </div>
      <h3 className="society-event__title">{event.title}</h3>
      <p className="society-event__when">{when(event)}</p>
      {where && <p className="society-event__where">{where}</p>}
      {event.venue_name && event.meeting_point && <p className="muted">Meet: {event.meeting_point}</p>}
      {event.description && <p className="society-event__description">{event.description}</p>}
      <div className="society-event__links">
        {event.crawl_id && <Link to={`/crawl/shared/${event.crawl_id}`}>See the pub crawl</Link>}
        {event.ticket_url && (
          <a href={event.ticket_url} target="_blank" rel="noreferrer">
            Tickets
          </a>
        )}
      </div>
    </article>
  )
}

function RegisterSociety({ onRegistered }: { onRegistered: () => void }) {
  const { city } = useCity()
  const [name, setName] = useState('')
  const [university, setUniversity] = useState('')
  const [description, setDescription] = useState('')
  const [instagram, setInstagram] = useState('')
  const [website, setWebsite] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      const society = await registerSociety({ city, name: name.trim(), university, description, instagram, website })
      setDone(`${society.name} is registered. Its page is public now; an admin will verify it.`)
      setName('')
      setUniversity('')
      setDescription('')
      setInstagram('')
      setWebsite('')
      onRegistered()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card society-form" onSubmit={onSubmit}>
      <h3 className="section-title">Register your society</h3>
      <p className="muted">Free. You can post your society's nights out once it's registered.</p>
      <div className="field">
        <label htmlFor="soc-name">Society name</label>
        <input id="soc-name" className="input" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="soc-uni">University (optional)</label>
        <input id="soc-uni" className="input" maxLength={80} value={university} onChange={(e) => setUniversity(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="soc-desc">About (optional)</label>
        <textarea id="soc-desc" className="textarea" maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div className="society-form__row">
        <div className="field">
          <label htmlFor="soc-ig">Instagram (optional)</label>
          <input id="soc-ig" className="input" placeholder="@yoursociety" value={instagram} onChange={(e) => setInstagram(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="soc-web">Website (optional)</label>
          <input id="soc-web" className="input" type="url" placeholder="https://" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </div>
      </div>
      {error && (
        <p className="notice notice--error" role="alert">
          {error}
        </p>
      )}
      {done && (
        <p className="notice notice--success" role="status">
          {done}
        </p>
      )}
      <button type="submit" className="btn btn--primary btn--block" disabled={busy || name.trim().length < 2}>
        {busy ? 'Registering…' : 'Register society'}
      </button>
    </form>
  )
}

function PostEvent({ societies, onPosted }: { societies: MySociety[]; onPosted: () => void }) {
  const { city } = useCity()
  const venues = useAsync(() => api.listVenues(city), [city])
  const [societyId, setSocietyId] = useState(societies[0]?.id ?? '')
  const [title, setTitle] = useState('')
  const [date, setDate] = useState('')
  const [start, setStart] = useState('19:00')
  const [end, setEnd] = useState('')
  const [venueId, setVenueId] = useState('')
  const [meetingPoint, setMeetingPoint] = useState('')
  const [ticketUrl, setTicketUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      const startsAt = new Date(`${date}T${start}`)
      let endsAt: Date | null = end ? new Date(`${date}T${end}`) : null
      if (endsAt && endsAt <= startsAt) endsAt = new Date(endsAt.getTime() + 86_400_000) // past midnight
      await api.postSocietyEvent({
        society_id: societyId,
        title: title.trim(),
        starts_at: startsAt.toISOString(),
        ends_at: endsAt?.toISOString(),
        venue_id: venueId || undefined,
        meeting_point: meetingPoint.trim() || undefined,
        ticket_url: ticketUrl.trim() || undefined,
      })
      setDone(`Posted: ${title.trim()}.`)
      setTitle('')
      setMeetingPoint('')
      setTicketUrl('')
      onPosted()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card society-form" onSubmit={onSubmit}>
      <h3 className="section-title">Post an event</h3>
      {societies.length > 1 && (
        <div className="field">
          <label htmlFor="ev-soc">Society</label>
          <select id="ev-soc" className="select" value={societyId} onChange={(e) => setSocietyId(e.target.value)}>
            {societies.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="field">
        <label htmlFor="ev-title">What's on</label>
        <input id="ev-title" className="input" required minLength={2} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="society-form__row society-form__row--three">
        <div className="field">
          <label htmlFor="ev-date">Date</label>
          <input id="ev-date" className="input" type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="ev-start">Starts</label>
          <input id="ev-start" className="input" type="time" required value={start} onChange={(e) => setStart(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="ev-end">Ends (optional)</label>
          <input id="ev-end" className="input" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="ev-venue">Venue (optional)</label>
        <select id="ev-venue" className="select" value={venueId} onChange={(e) => setVenueId(e.target.value)}>
          <option value="">{venues.loading ? 'Loading venues…' : 'No venue'}</option>
          {(venues.data ?? []).map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
              {v.area ? ` (${v.area})` : ''}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="ev-meet">Meeting point (optional)</label>
        <input id="ev-meet" className="input" maxLength={200} value={meetingPoint} onChange={(e) => setMeetingPoint(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="ev-ticket">Ticket link (optional)</label>
        <input id="ev-ticket" className="input" type="url" placeholder="https://" value={ticketUrl} onChange={(e) => setTicketUrl(e.target.value)} />
      </div>
      {error && (
        <p className="notice notice--error" role="alert">
          {error}
        </p>
      )}
      {done && (
        <p className="notice notice--success" role="status">
          {done}
        </p>
      )}
      <button type="submit" className="btn btn--primary btn--block" disabled={busy || !societyId || !title.trim() || !date}>
        {busy ? 'Posting…' : 'Post event'}
      </button>
    </form>
  )
}

/** Society events (backend: upcoming_events), registering a society and posting events. */
export function SocietiesSection() {
  const { city } = useCity()
  const auth = useAuth()
  const live = CITIES[city].live
  const events = useAsync(() => (live ? api.societyEvents(city) : Promise.resolve([])), [city, live])
  const mine = useAsync(() => (auth.user ? api.mySocieties() : Promise.resolve([])), [auth.user?.id])
  const [query, setQuery] = useState('')

  const all = useMemo(() => events.data ?? [], [events.data])
  const societyNames = useMemo(
    () => [...new Set(all.map((e) => e.society_name))].sort((a, b) => a.localeCompare(b)),
    [all],
  )
  const shown = useMemo(() => all.filter((e) => matchesSearch(e, query)), [all, query])
  const searching = query.trim().length > 0

  if (!live) return <CityNotLive />

  return (
    <div className="societies">
      <section aria-labelledby="events-title" className="societies__events">
        {all.length > 0 && <SocietySearch query={query} onChange={setQuery} societies={societyNames} />}

        <h2 id="events-title" className="section-title">
          Coming up
          {searching && all.length > 0 && (
            <span className="societies__count" aria-live="polite">
              {shown.length} of {all.length} {all.length === 1 ? 'event' : 'events'}
            </span>
          )}
        </h2>
        {events.loading && !events.data ? (
          <Loading label="Loading society events…" />
        ) : events.error ? (
          <ErrorState message={events.error} onRetry={events.reload} />
        ) : all.length === 0 ? (
          <Empty title="No society events coming up yet.">
            <p>Run a society? Register it below and post your first night out.</p>
          </Empty>
        ) : shown.length === 0 ? (
          <Empty title={`Nothing matches “${query.trim()}”.`}>
            <p>Try a society name, a venue or an area, like Jesmond.</p>
            <button type="button" className="btn" onClick={() => setQuery('')}>
              Clear search
            </button>
          </Empty>
        ) : (
          <div className="society-events">
            {shown.map((e) => (
              <EventCard key={e.event_id} event={e} />
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="run-title" className="societies__run">
        <h2 id="run-title" className="section-title">
          Run a society?
        </h2>
        {(mine.data ?? []).length > 0 && (
          <div className="card my-societies">
            <h3 className="section-title">Your societies</h3>
            <ul>
              {(mine.data ?? []).map((s) => (
                <li key={s.id}>
                  {s.name} <span className="muted">· {s.role === 'owner' ? 'owner' : 'committee'}</span>
                  {s.verified ? <span className="badge badge--muted">Verified</span> : <span className="muted"> · waiting for verification</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="societies__forms">
          {(mine.data ?? []).length > 0 && <PostEvent societies={mine.data ?? []} onPosted={events.reload} />}
          <RegisterSociety onRegistered={mine.reload} />
        </div>
      </section>
    </div>
  )
}
