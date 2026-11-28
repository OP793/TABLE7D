import { useState, type FormEvent } from 'react'
import { api, errorMessage } from '../lib/api'
import { USE_MOCKS } from '../lib/config'

interface Props {
  title: string
  intro: string
}

/** Email + password sign-in for venue staff and admins. */
export function StaffSignIn({ title, intro }: Props) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await api.signInWithPassword(email.trim(), password)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="page staff-signin" onSubmit={onSubmit}>
      <header>
        <h1 className="page__title">{title}</h1>
        <p className="page__subtitle">{intro}</p>
      </header>
      <div className="field">
        <label htmlFor="staff-email">Email</label>
        <input
          id="staff-email"
          className="input"
          type="email"
          autoComplete="username"
          inputMode="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="staff-password">Password</label>
        <input
          id="staff-password"
          className="input"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      {error && (
        <p className="notice notice--error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={busy}>
        {busy ? 'Signing in…' : 'Sign in'}
      </button>
      {USE_MOCKS && (
        <p className="notice">Demo mode: sign in as staff@demo.test or admin@demo.test with any password.</p>
      )}
    </form>
  )
}

export function NoAccess({ message }: { message: string }) {
  const [busy, setBusy] = useState(false)
  return (
    <div className="page">
      <div className="state">
        <p className="state__title">{message}</p>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            api.signOut().finally(() => setBusy(false))
          }}
        >
          Sign out
        </button>
      </div>
    </div>
  )
}
