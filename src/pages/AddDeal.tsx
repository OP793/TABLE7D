import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { DraftView } from '../components/DraftView'
import { api, errorMessage, submitPoster, submitPostText } from '../lib/api'
import { CITIES } from '../lib/cities'
import { useAsync } from '../lib/hooks'
import { downscaleImage, formatBytes } from '../lib/image'
import { useCity } from '../lib/city'
import type { ExtractDealInput, ExtractDealResult } from '../types/api'

const LocationPicker = lazy(() =>
  import('../components/LocationPicker').then((m) => ({ default: m.LocationPicker })),
)

/** Value of the venue dropdown option that opens the "new venue" fields. */
const NEW_VENUE = '__new'

type Mode = 'photo' | 'text'
type Phase = 'idle' | 'preparing' | 'uploading' | 'reading' | 'done'

export default function AddDeal() {
  const { city } = useCity()
  const [mode, setMode] = useState<Mode>('photo')
  const [image, setImage] = useState<Blob | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [originalSize, setOriginalSize] = useState(0)
  const [text, setText] = useState('')
  const [venueId, setVenueId] = useState('')
  const [newName, setNewName] = useState('')
  const [newArea, setNewArea] = useState('')
  const [newPosition, setNewPosition] = useState<[number, number] | null>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ExtractDealResult | null>(null)
  const cameraInput = useRef<HTMLInputElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const venues = useAsync(() => api.listVenues(city), [city])
  const addingVenue = venueId === NEW_VENUE

  // Venues belong to a city, so a city change clears the choice.
  useEffect(() => {
    setVenueId('')
    setNewPosition(null)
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
    if (addingVenue) {
      if (!newPosition || !newName.trim()) return
      base.new_venue = {
        name: newName.trim(),
        ...(newArea.trim() ? { area: newArea.trim() } : {}),
        lat: newPosition[0],
        lng: newPosition[1],
      }
    } else if (venueId) {
      base.venue_id = venueId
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
    setVenueId('')
    setNewName('')
    setNewArea('')
    setNewPosition(null)
    setResult(null)
    setError(null)
    setPhase('idle')
  }

  if (phase === 'done' && result) {
    return (
      <div className="page page--narrow add">
        <div className="sent" role="status">
          <span className="sent__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </span>
          <div>
            <h1 className="sent__title">Sent for review</h1>
            <p>Thanks. A person checks every deal before it goes live.</p>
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
  const venueReady = !addingVenue || (newName.trim().length >= 2 && newPosition !== null)
  const canSubmit = (mode === 'photo' ? Boolean(image) : text.trim().length >= 10) && venueReady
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
        <select
          id="venue"
          className="select"
          value={venueId}
          onChange={(e) => setVenueId(e.target.value)}
          disabled={busy || venues.loading}
        >
          <option value="">{venues.loading ? 'Loading venues…' : 'Not sure'}</option>
          {(venues.data ?? []).map((v) => (
            <option key={v.id} value={v.id}>
              {v.area ? `${v.name} (${v.area})` : v.name}
            </option>
          ))}
          <option value={NEW_VENUE}>+ Add a new venue</option>
        </select>
      </div>

      {addingVenue && (
        <fieldset className="add__venue">
          <legend className="add__subtitle">New venue in {config.name}</legend>
          <p className="add__size">It's added to the map when your deal is approved.</p>
          <div className="field">
            <label htmlFor="new-venue-name">Name</label>
            <input
              id="new-venue-name"
              className="input"
              required
              maxLength={120}
              placeholder="e.g. The Lamp & Ladder"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              disabled={busy}
            />
          </div>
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
          <div className="field">
            <span className="field__label">Where is it? Tap the map</span>
            <Suspense fallback={<div className="location-picker" aria-busy="true" />}>
              <LocationPicker center={config.center} zoom={config.zoom} value={newPosition} onChange={setNewPosition} />
            </Suspense>
            <p className="add__size">{newPosition ? 'Pin placed. Tap again to move it.' : 'No pin yet.'}</p>
          </div>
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
