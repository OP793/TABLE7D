import { NavLink } from 'react-router'

const icon = {
  tonight: (
    <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
  ),
  week: (
    <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </g>
  ),
  add: (
    <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <path d="M12 8v8M8 12h8" />
    </g>
  ),
  saved: <path d="M6 3h12v18l-6-4-6 4V3Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />,
  about: (
    <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6M12 7.5v.5" />
    </g>
  ),
}

const TABS = [
  { to: '/', label: 'Tonight', icon: icon.tonight, end: true },
  { to: '/week', label: 'This week', icon: icon.week, end: false },
  { to: '/add', label: 'Add', icon: icon.add, end: false },
  { to: '/saved', label: 'Saved', icon: icon.saved, end: false },
  { to: '/about', label: 'About', icon: icon.about, end: false },
]

export function TabBar() {
  return (
    <nav className="tabbar" aria-label="Main">
      <div className="tabbar__inner">
        {TABS.map((tab) => (
          <NavLink key={tab.to} to={tab.to} end={tab.end}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {tab.icon}
            </svg>
            {tab.label}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}
