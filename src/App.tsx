import { lazy, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router'
import { AgeGate } from './components/AgeGate'
import { SiteFooter, SiteHeader } from './components/SiteChrome'
import { Loading } from './components/States'
import { CityProvider } from './lib/city'
import { CONFIG_ERROR, USE_MOCKS } from './lib/config'
import { getAgeAnswer, getWelcomed, setAgeAnswer, type AgeAnswer } from './lib/storage'
import About from './pages/About'
import NotFound from './pages/NotFound'
import Tonight from './pages/Tonight'

const Week = lazy(() => import('./pages/Week'))
const Saved = lazy(() => import('./pages/Saved'))
const Deal = lazy(() => import('./pages/Deal'))
const Checkin = lazy(() => import('./pages/Checkin'))
const Login = lazy(() => import('./pages/Login'))
const Friends = lazy(() => import('./pages/Friends'))
const PubCrawl = lazy(() => import('./pages/PubCrawl'))
const SharedCrawl = lazy(() => import('./pages/SharedCrawl'))
const VenueDashboard = lazy(() => import('./pages/VenueDashboard'))
const Admin = lazy(() => import('./pages/Admin'))

const TITLES: [RegExp, string][] = [
  [/^\/$/, 'Tonight'],
  [/^\/week/, 'This week'],
  [/^\/saved/, 'Saved'],
  [/^\/deal\/[^/]+\/checkin/, 'Show at the bar'],
  [/^\/deal\//, 'Deal'],
  [/^\/login/, 'Log in'],
  [/^\/societies/, 'Societies'],
  [/^\/crawl\/shared\//, 'Shared pub crawl'],
  [/^\/crawl/, 'Pub crawl'],
  [/^\/venue/, 'Venue'],
  [/^\/admin/, 'Admin'],
  [/^\/about/, 'How it works'],
]

/** The check-in code is shown full screen, without the site header and footer. */
function isBare(pathname: string): boolean {
  return /^\/deal\/[^/]+\/checkin\/?$/.test(pathname)
}

/** First visit after the 18+ check: show the login page once. */
function Home() {
  if (!getWelcomed()) return <Navigate to="/login" replace />
  return <Tonight />
}

function Shell() {
  const { pathname, hash } = useLocation()
  const bare = isBare(pathname)

  // Start each page at the top (or at #section), with a clear tab title.
  useEffect(() => {
    const target = hash ? document.getElementById(hash.slice(1)) : null
    if (target) target.scrollIntoView()
    else window.scrollTo(0, 0)
    const title = TITLES.find(([pattern]) => pattern.test(pathname))?.[1]
    document.title = title ? `${title} · NorBea` : 'NorBea'
  }, [pathname, hash])

  return (
    <div className={bare ? 'site site--bare' : 'site'}>
      {USE_MOCKS && !bare && <div className="demo-banner">Demo data: not real deals</div>}
      {CONFIG_ERROR && <div className="notice notice--error">{CONFIG_ERROR}</div>}
      {!bare && <SiteHeader />}
      <main className="site__main">
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/week" element={<Week />} />
            <Route path="/saved" element={<Saved />} />
            <Route path="/deal/:id" element={<Deal />} />
            <Route path="/deal/:id/checkin" element={<Checkin />} />
            <Route path="/login" element={<Login />} />
            <Route path="/societies" element={<Friends />} />
            {/* Old address, kept so existing links still work. */}
            <Route path="/friends" element={<Navigate to="/societies" replace />} />
            <Route path="/crawl" element={<PubCrawl />} />
            <Route path="/crawl/shared/:id" element={<SharedCrawl />} />
            <Route path="/venue" element={<VenueDashboard />} />
            <Route path="/admin" element={<Admin />} />
            <Route path="/about" element={<About />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      {!bare && <SiteFooter />}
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
