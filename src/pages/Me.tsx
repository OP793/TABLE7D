import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api } from '../lib/api'
import { useAuth } from '../lib/hooks'

const ROLE_LABEL = { student: 'Student', staff: 'Venue staff', admin: 'Admin' } as const

function Chevron() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="m9 6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function Row({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} className="me-row">
      <span className="me-row__label">{label}</span>
      <Chevron />
    </Link>
  )
}

/**
 * The Me tab on phones: log in or out, and the staff links. On computers the
 * same things are in the site header and footer, but the page still works there.
 */
export default function Me() {
  const auth = useAuth()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const signedIn = Boolean(auth.user && !auth.user.isAnonymous)
  const role = auth.profile?.role

  function logOut() {
    setBusy(true)
    api
      .signOut()
      .then(() => navigate('/'))
      .finally(() => setBusy(false))
  }

  return (
    <div className="page page--narrow me">
      <header>
        <h1 className="page__title">Me</h1>
      </header>

      <section className="card me__account" aria-live="polite">
        {auth.loading ? (
          <p className="muted">Checking your account…</p>
        ) : signedIn ? (
          <>
            <div>
              <p className="me__label">Logged in as</p>
              <p className="me__email">{auth.user?.email}</p>
            </div>
            {role && <span className="badge badge--muted me__role">{ROLE_LABEL[role]}</span>}
            <button type="button" className="btn btn--block" disabled={busy} onClick={logOut}>
              {busy ? 'Logging out…' : 'Log out'}
            </button>
          </>
        ) : (
          <>
            <p>You're browsing as a guest. Log in to share pub crawls and post your society's nights out.</p>
            <Link to="/login" className="btn btn--primary btn--block">
              Log in
            </Link>
          </>
        )}
      </section>

      {!auth.loading && (
        <nav className="me__list" aria-label="More">
          <Row to="/add" label="Add a deal from a poster" />
          {(role === 'staff' || role === 'admin') && <Row to="/venue" label="Venue dashboard" />}
          {role === 'admin' && <Row to="/admin" label="Admin" />}
          {!signedIn && <Row to="/login?next=/venue" label="Run a venue? Venue log-in" />}
          <a className="me-row" href="https://www.drinkaware.co.uk" target="_blank" rel="noreferrer">
            <span className="me-row__label">Know your limits: drinkaware.co.uk</span>
            <Chevron />
          </a>
        </nav>
      )}

      <p className="me__footer">18+ only. Free for students.</p>
    </div>
  )
}
