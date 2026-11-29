import type { ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router'
import { BrandMark, CitySelect } from './SiteChrome'
import { SOCIAL_PATHS } from './SocialTabs'

// Phone layout (screens under 760px): a top bar and bottom tabs, like an app.
// Wider screens keep SiteHeader and SiteFooter.

/** Top bar: brand on the left, city on the right. Page titles live in each page. */
export function AppBar() {
  return (
    <header className="app-bar">
      <Link to="/" className="brand app-bar__brand" aria-label="NorBea home">
        <BrandMark size={28} />
        <span>NorBea</span>
      </Link>
      <CitySelect />
    </header>
  )
}

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

const MoonIcon = () => (
  <Icon>
    <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" />
  </Icon>
)

const CalendarIcon = () => (
  <Icon>
    <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
  </Icon>
)

const CameraIcon = () => (
  <Icon>
    <path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h2L9 4h6l1.5 2h2A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5Z" />
    <circle cx="12" cy="13" r="3.5" />
  </Icon>
)

const PeopleIcon = () => (
  <Icon>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
    <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14a6.5 6.5 0 0 1 3.5 6" />
  </Icon>
)

const PersonIcon = () => (
  <Icon>
    <circle cx="12" cy="8" r="4" />
    <path d="M4.5 21a7.5 7.5 0 0 1 15 0" />
  </Icon>
)

/** Pages reached from the Me tab, so Me stays lit while you're on them. */
const ME_PATHS = /^\/(me|login|venue|admin)(\/|$)/

const TABS = [
  { to: '/', label: 'Tonight', icon: <MoonIcon /> },
  { to: '/week', label: 'This week', icon: <CalendarIcon /> },
  // Middle tab: scan a bar's board or poster (the Add a deal page).
  { to: '/add', label: 'Scan', icon: <CameraIcon /> },
  { to: '/societies', label: 'Social', icon: <PeopleIcon />, paths: SOCIAL_PATHS },
  { to: '/me', label: 'Me', icon: <PersonIcon />, paths: ME_PATHS },
]

/** Bottom tab bar, the phone's main navigation. */
export function TabBar() {
  const { pathname } = useLocation()

  return (
    <nav className="tab-bar" aria-label="Main">
      {TABS.map((tab) => {
        const content = (
          <>
            <span className="tab__icon">{tab.icon}</span>
            <span className="tab__label">{tab.label}</span>
          </>
        )
        if (!tab.paths) {
          return (
            <NavLink key={tab.to} to={tab.to} end={tab.to === '/'} className="tab">
              {content}
            </NavLink>
          )
        }
        const active = tab.paths.test(pathname)
        return (
          <Link key={tab.to} to={tab.to} className={active ? 'tab active' : 'tab'} aria-current={active ? 'page' : undefined}>
            {content}
          </Link>
        )
      })}
    </nav>
  )
}
