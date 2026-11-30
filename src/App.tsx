import { lazy, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router'
import { AgeGate } from './components/AgeGate'
import { AppBar, TabBar } from './components/PhoneChrome'
import { InstallBanner } from './components/InstallBanner'
import { SiteFooter, SiteHeader } from './components/SiteChrome'
import { Loading } from './components/States'
import { CityProvider } from './lib/city'
import { CONFIG_ERROR, USE_MOCKS } from './lib/config'
import { PHONE, useMediaQuery } from './lib/hooks'
import { getAgeAnswer, setAgeAnswer, type AgeAnswer } from './lib/storage'
import NotFound from './pages/NotFound'
import Tonight from './pages/Tonight'

const Week = lazy(() => import('./pages/Week'))
const Deal = lazy(() => import('./pages/Deal'))
const Checkin = lazy(() => import('./pages/Checkin'))
const Login = lazy(() => import('./pages/Login'))
const Societies = lazy(() => import('./pages/Societies'))
const PubCrawl = lazy(() => import('./pages/PubCrawl'))
const SharedCrawl = lazy(() => import('./pages/SharedCrawl'))
const VenueDashboard = lazy(() => import('./pages/VenueDashboard'))
const Admin = lazy(() => import('./pages/Admin'))
const Me = lazy(() => import('./pages/Me'))
const AddDeal = lazy(() => import('./pages/AddDeal'))

const TITLES: [RegExp, string][] = [
  [/^\/$/, 'Tonight'],
  [/^\/week/, 'This week'],
  [/^\/deal\/[^/]+\/checkin/, 'Show at the bar'],
  [/^\/deal\//, 'Deal'],
  [/^\/login/, 'Log in'],
  [/^\/societies/, 'Societies · Social'],
  [/^\/crawl\/shared\//, 'Shared pub crawl'],
  [/^\/crawl/, 'Pub crawl · Social'],
  [/^\/venue/, 'Venue'],
  [/^\/admin/, 'Admin'],
  [/^\/me/, 'Me'],
  [/^\/add/, 'Add a deal'],
]

/** The check-in code is shown full screen, without the site header and footer. */
function isBare(pathname: string): boolean {
  return /^\/deal\/[^/]+\/checkin\/?$/.test(pathname)
}

function Shell() {
  const { pathname, hash } = useLocation()
  const bare = isBare(pathname)
  // Phones get an app layout (top bar + bottom tabs); computers keep the header and footer.
  const phone = useMediaQuery(PHONE)

  // Start each page at the top (or at #section), with a clear tab title.
  useEffect(() => {
    const target = hash ? document.getElementById(hash.slice(1)) : null
    if (target) target.scrollIntoView()
    else window.scrollTo(0, 0)
    const title = TITLES.find(([pattern]) => pattern.test(pathname))?.[1]
    document.title = title ? `${title} · NorBea` : 'NorBea'
  }, [pathname, hash])

  return (
    <div className={bare ? 'site site--bare' : phone ? 'site site--phone' : 'site'}>
      {USE_MOCKS && !bare && <div className="demo-banner">Demo data: not real deals</div>}
      {CONFIG_ERROR && <div className="notice notice--error">{CONFIG_ERROR}</div>}
      {!bare && (phone ? <AppBar /> : <SiteHeader />)}
      <main className="site__main">
        {phone && !bare && <InstallBanner />}
        <Suspense fallback={<Loading />}>
          <Routes>
            {/* No login on the way in: student features sign in as a guest when first used, and the
                venue dashboard and admin send people to /login themselves. */}
            <Route path="/" element={<Tonight />} />
            <Route path="/week" element={<Week />} />
            <Route path="/deal/:id" element={<Deal />} />
            <Route path="/deal/:id/checkin" element={<Checkin />} />
            <Route path="/login" element={<Login />} />
            <Route path="/societies" element={<Societies />} />
            {/* Social is Societies and Pub crawl as two tabs; it opens on Societies. */}
            <Route path="/social" element={<Navigate to="/societies" replace />} />
            {/* Old addresses, kept so existing links still land somewhere useful. */}
            <Route path="/friends" element={<Navigate to="/societies" replace />} />
            <Route path="/saved" element={<Navigate to="/" replace />} />
            <Route path="/about" element={<Navigate to="/" replace />} />
            <Route path="/crawl" element={<PubCrawl />} />
            <Route path="/crawl/shared/:id" element={<SharedCrawl />} />
            <Route path="/venue" element={<VenueDashboard />} />
            <Route path="/admin" element={<Admin />} />
            <Route path="/me" element={<Me />} />
            <Route path="/add" element={<AddDeal />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      {!bare && (phone ? <TabBar /> : <SiteFooter />)}
    </div>
  )
}

export default function App() {
  const [age, setAge] = useState<AgeAnswer>(getAgeAnswer)

  if (age !== 'yes') {
    return (
      <AgeGate
        answer={age}
        onAnswer={(answer) => {
          setAgeAnswer(answer)
          setAge(answer)
        }}
      />
    )
  }

  return (
    <BrowserRouter>
      <CityProvider>
        <Shell />
      </CityProvider>
    </BrowserRouter>
  )
}
