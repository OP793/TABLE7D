import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { DraftView } from '../components/DraftView'
import { api, errorMessage, submitPoster, submitPostText } from '../lib/api'
import { useAsync } from '../lib/hooks'
import { downscaleImage, formatBytes } from '../lib/image'
import { useCity } from '../lib/city'
import type { ExtractDealResult } from '../types/api'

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
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ExtractDealResult | null>(null)
  const cameraInput = useRef<HTMLInputElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const venues = useAsync(() => api.listVenues(city), [city])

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
    const base = { city_id: city, ...(venueId ? { venue_id: venueId } : {}) }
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
          {result.venue_match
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
  const canSubmit = mode === 'photo' ? Boolean(image) : text.trim().length >= 10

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
              {v.name} ({v.area})
            </option>
          ))}
        </select>
      </div>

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
