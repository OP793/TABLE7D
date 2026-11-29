import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { DraftView } from '../components/DraftView'
import { ReviewCard } from '../components/ReviewCard'
import { Loading } from '../components/States'
import { api, errorMessage, submitPoster, submitPostText } from '../lib/api'
import { CITIES } from '../lib/cities'
import { useAsync, useAuth } from '../lib/hooks'
import { downscaleImage, formatBytes } from '../lib/image'
import { useCity } from '../lib/city'
import type { ExtractDealInput, ExtractDealResult, Venue } from '../types/api'

const LocationPicker = lazy(() =>
  import('../components/LocationPicker').then((m) => ({ default: m.LocationPicker })),
)

const sameName = (a: string, b: string) => a.replace(/\s+/g, ' ').trim().toLowerCase() === b.replace(/\s+/g, ' ').trim().toLowerCase()

/**
 * Admins check their own scan and approve it here, instead of finding it in the review queue.
 * Nothing the AI reads goes live until they press Approve.
 */
function ApproveNow({ ids, venues, onVenuesChanged }: { ids: string[]; venues: Venue[]; onVenuesChanged: () => void }) {
  const { data, error, loading, reload } = useAsync(() => api.listDrafts(), [])
  const [handled, setHandled] = useState<Record<string, string>>({})

  if (loading && !data) return <Loading label="Loading your deals…" />
  if (error) return <p className="notice notice--error">{error} They're waiting in the review queue.</p>
  const drafts = new Map((data ?? []).map((d) => [d.id, d]))

  return (
    <>
      {ids.map((id) => {
        const draft = drafts.get(id)
        if (handled[id]) {
          return (
            <p key={id} className="notice notice--success" role="status">
              {handled[id]}
            </p>
          )
        }
        if (!draft) return null
        const venueName = draft.venue_id
          ? (venues.find((v) => v.id === draft.venue_id)?.name ?? 'Unknown venue')
          : draft.venue_request
            ? `${draft.venue_request.name} (new)`
            : null
        return (
          <ReviewCard
            key={id}
            draft={draft}
            venueName={venueName}
            venues={venues}
            onChanged={reload}
            onDone={(message) => {
              setHandled((h) => ({ ...h, [id]: message }))
              // Approving a new venue links the other drafts to it and adds it to the list.
              if (draft.venue_request) {
                reload()
                onVenuesChanged()
              }
            }}
          />
        )
      })}
    </>
  )
}

type Mode = 'photo' | 'text'
type Phase = 'idle' | 'preparing' | 'uploading' | 'reading' | 'done'

export default function AddDeal() {
  const { city } = useCity()
  const auth = useAuth()
  const [mode, setMode] = useState<Mode>('photo')
  const [image, setImage] = useState<Blob | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [originalSize, setOriginalSize] = useState(0)
  const [text, setText] = useState('')
  const [venueText, setVenueText] = useState('')
  const [newArea, setNewArea] = useState('')
  const [showMap, setShowMap] = useState(false)
  const [newPosition, setNewPosition] = useState<[number, number] | null>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ExtractDealResult | null>(null)
  const cameraInput = useRef<HTMLInputElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const venues = useAsync(() => api.listVenues(city), [city])
  // A typed name is either a venue we know or a new one, which is requested with the deal.
  const typed = venueText.replace(/\s+/g, ' ').trim()
  const knownVenue = typed ? (venues.data ?? []).find((v) => sameName(v.name, typed)) : undefined
  const addingVenue = typed.length >= 2 && !knownVenue && !venues.loading

  // Venues belong to a city, so a city change clears the choice.
  useEffect(() => {
    setVenueText('')
    setNewPosition(null)
    setShowMap(false)
  }, [city])

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview])

  async function onFile(file: File | undefined) {
    if (!file) return
    setError(null)
    setPhase('preparing')
    try {
      const small = await downscaleImage(file, 1600, 0.8)
      setOriginalSize(file.size)
      setImage(small)
      setPreview(URL.createObjectURL(small))
      setPhase('idle')
    } catch (err) {
      setError(errorMessage(err))
      setPhase('idle')
    }
  }

  function clearImage() {
    setImage(null)
    setPreview(null)
    if (cameraInput.current) cameraInput.current.value = ''
    if (fileInput.current) fileInput.current.value = ''
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    // A new venue goes with the deal and is only created when an admin approves it.
    const base: Omit<ExtractDealInput, 'image_path' | 'post_text'> = { city_id: city }
    if (knownVenue) {
      base.venue_id = knownVenue.id
    } else if (addingVenue) {
      base.new_venue = {
        name: typed,
        ...(newArea.trim() ? { area: newArea.trim() } : {}),
        ...(newPosition ? { lat: newPosition[0], lng: newPosition[1] } : {}),
      }
    }
    try {
      let res: ExtractDealResult
      if (mode === 'photo') {
        if (!image) return
        setPhase('uploading')
        const timer = window.setTimeout(() => setPhase('reading'), 900)
        try {
          res = await submitPoster(image, base)
        } finally {
          window.clearTimeout(timer)
        }
      } else {
        if (!text.trim()) return
        setPhase('reading')
        res = await submitPostText({ ...base, post_text: text.trim() })
      }
      setResult(res)
      setPhase('done')
    } catch (err) {
      setError(errorMessage(err))
      setPhase('idle')
    }
  }

  function reset() {
    clearImage()
    setText('')
    setVenueText('')
    setNewArea('')
    setNewPosition(null)
    setShowMap(false)
    setResult(null)
    setError(null)
    setPhase('idle')
  }

  if (phase === 'done' && result) {
    // Admins approve their own scans here. Nothing goes live until they press Approve.
    const ownIds = result.drafts.map((d) => d.id).filter((id): id is string => Boolean(id))
    const approveHere = auth.profile?.role === 'admin' && ownIds.length > 0
    return (
      <div className="page page--narrow add">
        <div className="sent" role="status">
          <span className="sent__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </span>
          <div>
            {approveHere ? (
              <>
                <h1 className="sent__title">Check it and approve</h1>
                <p>
                  You're an admin, so you can approve {ownIds.length === 1 ? 'this deal' : 'these deals'} now. Nothing
                  the AI read goes live until you do, and anything you leave waits in the review queue.
                </p>
              </>
            ) : (
              <>
                <h1 className="sent__title">Sent for review</h1>
                <p>Thanks. A person checks every deal before it goes live.</p>
              </>
            )}
          </div>
        </div>
        <p className="add__match">
          {result.new_venue
            ? `${result.new_venue.name}${result.new_venue.area ? `, ${result.new_venue.area}` : ''} goes on the map when your deal is approved.`
            : result.venue_match
              ? `Matched to ${result.venue_match.name}${result.venue_match.area ? `, ${result.venue_match.area}` : ''}.`
              : "We couldn't match a venue yet. Our team will check."}
        </p>
        {result.drafts.length === 0 ? (
          <p className="notice">We couldn't read a deal from that. Our team will take a look.</p>
        ) : approveHere ? (
          <ApproveNow ids={ownIds} venues={venues.data ?? []} onVenuesChanged={venues.reload} />
        ) : (
          <>
            <h2 className="add__subtitle">What we read</h2>
            {result.drafts.map((draft, i) => (
              <DraftView key={i} draft={draft} />
            ))}
          </>
        )}
        <button type="button" className="btn btn--primary btn--lg btn--block" onClick={reset}>
          Add another
        </button>
        <Link to="/" className="btn btn--ghost btn--block">
          Back to tonight
        </Link>
      </div>
    )
  }

  const busy = phase !== 'idle'
  const canSubmit = mode === 'photo' ? Boolean(image) : text.trim().length >= 10
  const config = CITIES[city]

  return (
    <form className="page page--narrow add" onSubmit={onSubmit}>
      <header>
        <h1 className="page__title">Add a deal</h1>
        <p className="page__subtitle">
          Seen a deal on a poster, a chalkboard or a post? Snap it or paste it. We read it for you, and a person checks it
          before it goes live.
        </p>
      </header>

      <div className="segmented add__mode" role="group" aria-label="How to add">
        <button type="button" aria-pressed={mode === 'photo'} onClick={() => setMode('photo')} disabled={busy}>
          Poster photo
        </button>
        <button type="button" aria-pressed={mode === 'text'} onClick={() => setMode('text')} disabled={busy}>
          Paste text
        </button>
      </div>

      {mode === 'photo' ? (
        <section className="add__photo">
          <input
            ref={cameraInput}
            className="visually-hidden"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => void onFile(e.target.files?.[0])}
            tabIndex={-1}
            aria-hidden="true"
          />
          <input
            ref={fileInput}
            id="poster-file"
            className="visually-hidden"
            type="file"
            accept="image/*"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
          {preview ? (
            <div className="add__preview">
              <img src={preview} alt="Your poster photo" />
              <p className="add__size">
                {image && `Resized from ${formatBytes(originalSize)} to ${formatBytes(image.size)}`}
              </p>
              <button type="button" className="btn btn--ghost btn--small" onClick={clearImage} disabled={busy}>
                Choose a different photo
              </button>
            </div>
          ) : (
            <div className="add__pickers">
              <button
                type="button"
                className="btn btn--lg btn--block"
                onClick={() => cameraInput.current?.click()}
                disabled={busy}
              >
                Take a photo
              </button>
              <label htmlFor="poster-file" className="btn btn--ghost btn--block" aria-disabled={busy}>
                Choose from your photos
              </label>
              {phase === 'preparing' && <p className="notice">Preparing your photo…</p>}
            </div>
          )}
        </section>
      ) : (
        <div className="field">
          <label htmlFor="post-text">Post text</label>
          <textarea
            id="post-text"
            className="textarea"
            placeholder="e.g. Wednesdays at The Lamp & Ladder: 3 cocktails for £15, 9pm till late"
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={busy}
          />
        </div>
      )}

      <div className="field">
        <label htmlFor="venue">Venue (if you know it)</label>
        <input
          id="venue"
          className="input"
          list="venue-options"
          autoComplete="off"
          maxLength={120}
          placeholder="Leave blank and we'll read it off the poster"
          value={venueText}
          onChange={(e) => setVenueText(e.target.value)}
          disabled={busy}
        />
        <datalist id="venue-options">
          {(venues.data ?? []).map((v) => (
            <option key={v.id} value={v.name} label={v.area || undefined} />
          ))}
        </datalist>
        {knownVenue && <p className="add__size">{knownVenue.area ? `${knownVenue.name}, ${knownVenue.area}` : knownVenue.name}</p>}
      </div>

      {addingVenue && (
        <fieldset className="add__venue">
          <legend className="add__subtitle">New venue: {typed}</legend>
          <p className="add__size">
            We don't have this one in {config.name} yet. It's added to the map when your deal is approved.
          </p>
          <div className="field">
            <label htmlFor="new-venue-area">Area (optional)</label>
            <input
              id="new-venue-area"
              className="input"
              list="new-venue-areas"
              maxLength={60}
              value={newArea}
              onChange={(e) => setNewArea(e.target.value)}
              disabled={busy}
            />
            <datalist id="new-venue-areas">
              {config.areas.map((a) => (
                <option key={a} value={a} />
              ))}
            </datalist>
          </div>
          {showMap ? (
            <div className="field">
              <span className="field__label">Where is it? Tap the map</span>
              <Suspense fallback={<div className="location-picker" aria-busy="true" />}>
                <LocationPicker center={config.center} zoom={config.zoom} value={newPosition} onChange={setNewPosition} />
              </Suspense>
              <p className="add__size">{newPosition ? 'Pin placed. Tap again to move it.' : 'No pin yet.'}</p>
            </div>
          ) : (
            <button type="button" className="btn btn--ghost btn--small" onClick={() => setShowMap(true)} disabled={busy}>
              Pin it on the map (optional)
            </button>
          )}
        </fieldset>
      )}

      {error && (
        <p className="notice notice--error" role="alert">
          {error}
        </p>
      )}

      <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={!canSubmit || busy}>
        {phase === 'uploading'
          ? 'Uploading…'
          : phase === 'reading'
            ? 'Reading the deal…'
            : 'Send for review'}
      </button>
      <p className="add__note">
        Only send deals the venue is really running. No photos of people, please.
      </p>
    </form>
  )
}
