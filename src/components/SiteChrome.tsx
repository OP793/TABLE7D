import { Link, NavLink } from 'react-router'

const NAV = [
  { to: '/', label: 'Tonight', end: true },
  { to: '/week', label: 'This week', end: false },
  { to: '/add', label: 'Add a deal', end: false },
  { to: '/saved', label: 'Saved', end: false },
  { to: '/about', label: 'How it works', end: false },
]

function Brand() {
  return (
    <Link to="/" className="brand" aria-label="NCL Deals home">
      <svg viewBox="0 0 64 64" width="30" height="30" aria-hidden="true">
        <defs>
          <mask id="brand-moon">
            <rect width="64" height="64" fill="#fff" />
            <circle cx="39.5" cy="25.5" r="13" fill="#000" />
          </mask>
        </defs>
        <rect width="64" height="64" rx="14" fill="#20242d" />
        <circle cx="30" cy="34" r="16" fill="#ffc94d" mask="url(#brand-moon)" />
      </svg>
      <span>NCL Deals</span>
    </Link>
  )
}

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Brand />
        <nav className="site-nav" aria-label="Main">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end}>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <Link to="/venue" className="btn btn--small btn--ghost site-header__venues">
          For venues
        </Link>
      </div>
    </header>
  )
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <div className="site-footer__about">
          <Brand />
          <p>What's cheap tonight at independent pubs and bars in Newcastle, with Durham next. Free for students.</p>
        </div>
        <nav className="site-footer__links" aria-label="Footer">
          <Link to="/about">How it works</Link>
          <Link to="/about#privacy">Privacy</Link>
          <Link to="/add">Add a deal</Link>
          <Link to="/venue">For venues</Link>
          <a href="https://www.drinkaware.co.uk" target="_blank" rel="noreferrer">
            drinkaware.co.uk
          </a>
        </nav>
        <p className="site-footer__small">
          18+ only. Featured deals are paid for by venues and always labelled. Please drink responsibly.
        </p>
      </div>
    </footer>
  )
}
