import type { ReactNode } from 'react'
import { NavLink } from 'react-router'

/** Pages in the Social section, so its link in the header and tab bar stays lit on either tab. */
export const SOCIAL_PATHS = /^\/(social|societies|crawl)(\/|$)/

/**
 * Heading for the Social section: the "Social" title and a switch between its two tabs,
 * Societies (/societies) and Pub crawl (/crawl). Each tab keeps its own address, so links
 * and the back button still work. `children` goes under the switch (the tab's intro).
 */
export function SocialTabs({ children }: { children?: ReactNode }) {
  return (
    <header className="social-head">
      <h1 className="page__title">Social</h1>
      <nav className="segmented social-tabs" aria-label="Social">
        <NavLink to="/societies">Societies</NavLink>
        <NavLink to="/crawl">Pub crawl</NavLink>
      </nav>
      {children}
    </header>
  )
}
