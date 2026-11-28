import { useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { api, errorMessage } from '../lib/api'
import { USE_MOCKS } from '../lib/config'
import { setWelcomed } from '../lib/storage'

/** Only allow in-site paths for ?next= (no open redirects). */
function safeNext(value: string | null): string | null {
  return value && value.startsWith('/') && !value.startsWith('//') ? value : null
}

export default function Login() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState<'login' | 'signup' | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function afterSignIn() {
    setWelcomed()
    const profile = await api.getProfile().catch(() => null)
    if (next) return navigate(next, { replace: true })
    if (profile?.role === 'admin') return navigate('/admin', { replace: true })
    if (profile?.role === 'staff') return navigate('/venue', { replace: true })
    navigate('/', { replace: true })
  }

  async function run(kind: 'login' | 'signup') {
    setError(null)
    if (!email.trim() || !password) {
      setError('Enter your email and a password.')
      return
    }
    setBusy(kind)
    try {
      if (kind === 'login') await api.signInWithPassword(email.trim(), password)
      else await api.signUp(email.trim(), password)
      await afterSignIn()
    } catch (err) {
      setError(errorMessage(err))
      setBusy(null)
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    void run('login')
  }

  return (
    <div className="page page--narrow login">
      <form className="login__panel" onSubmit={onSubmit} noValidate>
        <header className="login__header">
          <h1 className="page__title">Log in to NorBea</h1>
          <p className="page__subtitle">Save deals, plan pub crawls and see what your friends are up to.</p>
        </header>

        <div className="field">
          <label htmlFor="login-email">Email</label>
          <input
            id="login-email"
            className="input input--big"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="login-password">Password</label>
          <input
            id="login-password"
            className="input input--big"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        {error && (
          <p className="notice notice--error" role="alert">
            {error}
          </p>
        )}

        <div className="login__actions">
          <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={busy !== null}>
            {busy === 'login' ? 'Logging in…' : 'Log in'}
          </button>
          <button
            type="button"
            className="btn btn--secondary btn--lg btn--block"
            disabled={busy !== null}
            onClick={() => void run('signup')}
          >
            {busy === 'signup' ? 'Making your account…' : 'Make an account'}
          </button>
          <button
            type="button"
            className="btn btn--ghost btn--lg btn--block login__skip"
            disabled={busy !== null}
            onClick={() => {
              setWelcomed()
              navigate('/', { replace: true })
            }}
          >
            No thanks, just show me deals
          </button>
        </div>

        {USE_MOCKS && (
          <p className="notice">
            Demo mode: venue staff use staff@demo.test and admins use admin@demo.test, with any password. "Make an
            account" creates a demo account in this browser.
          </p>
        )}
      </form>
    </div>
  )
}
