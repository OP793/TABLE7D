import { useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router'
import { api } from '../lib/api'
import { CITY_LIST, isCity } from '../lib/cities'
import { useCity } from '../lib/city'
import { useAuth } from '../lib/hooks'
import { SOCIAL_PATHS } from './SocialTabs'

const NAV = [
  { to: '/', label: 'Tonight', end: true },
  { to: '/week', label: 'This week', end: false },
  // Social is Societies and Pub crawl as two tabs; it opens on Societies.
  { to: '/societies', label: 'Social', end: false, paths: SOCIAL_PATHS },
  { to: '/add', label: 'Add a deal', end: false },
]

export function BrandMark({ size = 30 }: { size?: number }) {
  // A map pin with a crescent moon: deals, tonight. Same drawing as public/favicon.svg.
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <defs>
        <mask id={`moon-${size}`}>
          <rect width="64" height="64" fill="#fff" />
          <circle cx="34.375" cy="24.625" r="4.44" fill="#000" />
        </mask>
      </defs>
      <rect width="64" height="64" rx="14" fill="#202024" />
      <g transform="translate(32 32) scale(1.55) translate(-32 -32)">
        <path d="M24.5 17.25H39.5A4.5 4.5 0 0 1 44 21.75V33.75L33.1 45.47Q32 46.65 30.9 45.47L20 33.75V21.75A4.5 4.5 0 0 1 24.5 17.25Z" fill="#f0b440" />
        <circle cx="31.875" cy="27.125" r="5.625" fill="#202024" mask={`url(#moon-${size})`} />
      </g>
    </svg>
  )
}

function Brand() {
  return (
    <Link to="/" className="brand" aria-label="NorBea home">
      <BrandMark />
      <span>NorBea</span>
    </Link>
  )
}

export function CitySelect() {
  const { city, setCity } = useCity()
  return (
    <label className="city-select">
      <span className="visually-hidden">City</span>
      <select
        value={city}
        onChange={(e) => {
          if (isCity(e.target.value)) setCity(e.target.value)
        }}
      >
        {CITY_LIST.map((c) => (
          <option key={c.slug} value={c.slug}>
            {c.name}
          </option>
        ))}
      </select>
    </label>
  )
}

function AccountLink() {
  const auth = useAuth()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const signedIn = Boolean(auth.user && !auth.user.isAnonymous)

  if (auth.loading) return <span className="account-link account-link--placeholder" />
  if (!signedIn) {
    return (
      <Link to="/login" className="btn btn--small btn--ghost account-link">
        Log in
      </Link>
    )
  }
  return (
    <button
      type="button"
      className="btn btn--small btn--ghost account-link"
      disabled={busy}
      onClick={() => {
        setBusy(true)
        api
          .signOut()
          .then(() => navigate('/'))
          .finally(() => setBusy(false))
      }}
    >
      Log out
    </button>
  )
}

export function SiteHeader() {
  const { pathname } = useLocation()

  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Brand />
        <nav className="site-nav" aria-label="Main">
          {NAV.map((item) => {
            if (!item.paths) {
              return (
                <NavLink key={item.to} to={item.to} end={item.end}>
                  {item.label}
                </NavLink>
              )
            }
            // Lit on every page in its section, not only the one it links to.
            const active = item.paths.test(pathname)
            return (
              <Link
                key={item.to}
                to={item.to}
                className={active ? 'active' : undefined}
                aria-current={active ? 'page' : undefined}
              >
                {item.label}
              </Link>
            )
          })}
        </nav>
        <div className="site-header__right">
          <CitySelect />
          <AccountLink />
        </div>
      </div>
    </header>
  )
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <p>
        18+ only. Know your limits:{' '}
        <a href="https://www.drinkaware.co.uk" target="_blank" rel="noreferrer">
          drinkaware.co.uk
        </a>
      </p>
      <p>
        Free for students. Run a venue? <Link to="/login?next=/venue">Venue log-in</Link>
      </p>
    </footer>
  )
}
