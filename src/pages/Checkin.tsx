import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api, errorMessage, startCheckin } from '../lib/api'
import { formatTime } from '../lib/format'
import { useNow } from '../lib/hooks'
import { getActiveCheckin, setActiveCheckin } from '../lib/storage'
import { useDeal } from '../lib/useDeal'
import type { StartCheckinResult } from '../types/api'

type Status = 'loading' | 'active' | 'expired' | 'redeemed' | 'error'

/** Keep the screen on while the code is showing (where supported). */
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let cancelled = false
    const request = () =>
      navigator.wakeLock
        .request('screen')
        .then((l) => {
          if (cancelled) void l.release()
          else lock = l
        })
        .catch(() => {})
    void request()
    const onVisible = () => document.visibilityState === 'visible' && void request()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
      void lock?.release().catch(() => {})
    }
  }, [active])
}

function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export default function Checkin() {
  const { id = '' } = useParams()
  const { deal } = useDeal(id)
  const [checkin, setCheckin] = useState<StartCheckinResult | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [error, setError] = useState<string | null>(null)
  const [redeemedAt, setRedeemedAt] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const pending = useRef<{ attempt: number; promise: Promise<StartCheckinResult> } | null>(null)
  const now = useNow(250)

  // Get a code: reuse an unexpired one from this session, else start a new one.
  useEffect(() => {
    let alive = true
    const existing = attempt === 0 ? getActiveCheckin(id) : null
    if (existing && Date.parse(existing.expires_at) > Date.now()) {
      setCheckin(existing)
      setStatus('active')
      return
    }
    setStatus('loading')
    setError(null)
    // StrictMode runs effects twice in development; share one request.
    if (pending.current?.attempt !== attempt) {
      pending.current = { attempt, promise: startCheckin(id) }
    }
    pending.current.promise.then(
      (result) => {
        if (!alive) return
        setActiveCheckin(id, result)
        setCheckin(result)
        setStatus('active')
      },
      (err: unknown) => {
        if (!alive) return
        setError(errorMessage(err))
        setStatus('error')
      },
    )
    return () => {
      alive = false
    }
  }, [id, attempt])

  // Watch for the staff redeeming it.
  const onRow = useCallback(
    (row: { redeemed_at: string | null; status?: string }) => {
      if (row.redeemed_at || row.status === 'redeemed') {
        setRedeemedAt(row.redeemed_at)
        setStatus('redeemed')
        setActiveCheckin(id, null)
      } else if (row.status === 'expired') {
        setStatus('expired')
        setActiveCheckin(id, null)
      }
    },
    [id],
  )

  useEffect(() => {
    if (!checkin || status !== 'active') return
    return api.watchCheckin(checkin.checkin_id, onRow)
  }, [checkin, status, onRow])

  // Expire on the device clock.
  const remaining = checkin ? Date.parse(checkin.expires_at) - now.getTime() : 0
  useEffect(() => {
    if (status === 'active' && checkin && remaining <= 0) {
      setStatus('expired')
      setActiveCheckin(id, null)
    }
  }, [status, checkin, remaining, id])

  useWakeLock(status === 'active')

  const newCode = () => {
    setCheckin(null)
    setAttempt((a) => a + 1)
  }

  return (
    <div className={`checkin checkin--${status}`}>
      <div className="checkin__top">
        <Link to={`/deal/${id}`} className="checkin__close" aria-label="Close">
          ×
        </Link>
      </div>

      <div className="checkin__deal">
        <p className="checkin__venue">{deal?.venue_name ?? checkin?.venue_name ?? ' '}</p>
        <p className="checkin__title">{deal?.title ?? checkin?.deal_title ?? ' '}</p>
      </div>

      <div className="checkin__body" aria-live="polite">
        {status === 'loading' && (
          <>
            <div className="spinner" aria-hidden="true" />
            <p>Getting your code…</p>
          </>
        )}

        {status === 'active' && checkin && (
          <>
            <p className="checkin__label">Show this to the bar staff</p>
            <p className="checkin__code" aria-label={`Code ${checkin.code.split('').join(' ')}`}>
              {checkin.code}
            </p>
            <p className="checkin__countdown">
              Expires in <strong>{formatCountdown(remaining)}</strong>
            </p>
            <p className="checkin__hint">They'll type it in. This screen updates by itself.</p>
          </>
        )}

        {status === 'redeemed' && (
          <>
            <div className="checkin__tick" aria-hidden="true">
              <svg viewBox="0 0 52 52">
                <circle cx="26" cy="26" r="24" />
                <path d="M15 27l7 7 15-16" />
              </svg>
            </div>
            <p className="checkin__done">You're checked in</p>
            <p className="checkin__hint">
              {redeemedAt ? `Confirmed at ${formatTime(new Date(redeemedAt).toTimeString())}. ` : ''}Enjoy, and get home safe.
            </p>
            <Link to="/" className="btn btn--primary btn--lg btn--block">
              Done
            </Link>
          </>
        )}

        {status === 'expired' && (
          <>
            <p className="checkin__done">This code has expired</p>
            <p className="checkin__hint">Codes last a few minutes. Get a new one when you're at the bar.</p>
            <button type="button" className="btn btn--primary btn--lg btn--block" onClick={newCode}>
              Get a new code
            </button>
          </>
        )}

        {status === 'error' && (
          <>
            <p className="checkin__done">Couldn't get a code</p>
            <p className="checkin__hint">{error}</p>
            <button type="button" className="btn btn--primary btn--lg btn--block" onClick={newCode}>
              Try again
            </button>
          </>
        )}
      </div>
    </div>
  )
}
