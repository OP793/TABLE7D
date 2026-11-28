import { useCallback, useEffect, useRef, useState } from 'react'
import type { AuthUser, Profile } from '../types/api'
import { api, errorMessage } from './api'

export interface AsyncState<T> {
  data: T | undefined
  error: string | null
  loading: boolean
  reload: () => void
}

/** Runs an async loader whenever deps change; ignores stale responses. */
export function useAsync<T>(load: () => Promise<T>, deps: unknown[]): AsyncState<T> {
  const [data, setData] = useState<T | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [nonce, setNonce] = useState(0)
  const loadRef = useRef(load)
  loadRef.current = load

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError(null)
    loadRef.current().then(
      (value) => {
        if (!alive) return
        setData(value)
        setLoading(false)
      },
      (err: unknown) => {
        if (!alive) return
        setError(errorMessage(err))
        setLoading(false)
      },
    )
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce])

  const reload = useCallback(() => setNonce((n) => n + 1), [])
  return { data, error, loading, reload }
}

export interface AuthState {
  loading: boolean
  user: AuthUser | null
  profile: Profile | null
}

/** Current user and profile, kept in sync with sign-in / sign-out. */
export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>({ loading: true, user: null, profile: null })

  useEffect(() => {
    let alive = true
    const load = async () => {
      try {
        const user = await api.getUser()
        const profile = user ? await api.getProfile().catch(() => null) : null
        if (alive) setState({ loading: false, user, profile })
      } catch {
        if (alive) setState({ loading: false, user: null, profile: null })
      }
    }
    void load()
    const off = api.onAuthChange(() => void load())
    return () => {
      alive = false
      off()
    }
  }, [])

  return state
}

/** True while the media query matches, e.g. useMediaQuery('(min-width: 960px)'). */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const list = window.matchMedia(query)
    const onChange = () => setMatches(list.matches)
    onChange()
    list.addEventListener('change', onChange)
    return () => list.removeEventListener('change', onChange)
  }, [query])
  return matches
}

/** Wide screens get side-by-side layouts. Keep in sync with the CSS breakpoint. */
export const WIDE = '(min-width: 960px)'

/** Phones get the app layout: a top bar and bottom tabs instead of the site header and footer. */
export const PHONE = '(max-width: 759px)'

/** Re-render every `ms` milliseconds (for countdowns and "live now"). */
export function useNow(ms = 1000): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), ms)
    return () => window.clearInterval(timer)
  }, [ms])
  return now
}
