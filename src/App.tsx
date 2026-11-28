import { lazy, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Route, Routes, useLocation } from 'react-router'
import { AgeGate } from './components/AgeGate'
import { Loading } from './components/States'
import { TabBar } from './components/TabBar'
import { CONFIG_ERROR, USE_MOCKS } from './lib/config'
import { getAgeAnswer, setAgeAnswer, type AgeAnswer } from './lib/storage'
import About from './pages/About'
import NotFound from './pages/NotFound'
import Tonight from './pages/Tonight'

const Week = lazy(() => import('./pages/Week'))
const Saved = lazy(() => import('./pages/Saved'))
const Deal = lazy(() => import('./pages/Deal'))
const Checkin = lazy(() => import('./pages/Checkin'))
const AddDeal = lazy(() => import('./pages/AddDeal'))
const VenueDashboard = lazy(() => import('./pages/VenueDashboard'))
const Admin = lazy(() => import('./pages/Admin'))

const TITLES: [RegExp, string][] = [
  [/^\/$/, 'Tonight'],
  [/^\/week/, 'This week'],
  [/^\/saved/, 'Saved'],
  [/^\/deal\/[^/]+\/checkin/, 'Show at the bar'],
  [/^\/deal\//, 'Deal'],
  [/^\/add/, 'Add a deal'],
  [/^\/venue/, 'Venue'],
  [/^\/admin/, 'Admin'],
  [/^\/about/, 'About'],
]

/** Routes that take the whole screen (no tab bar). */
function isBare(pathname: string): boolean {
  return /^\/deal\/[^/]+\/checkin\/?$/.test(pathname) || pathname.startsWith('/venue') || pathname.startsWith('/admin')
}

function Shell() {
  const { pathname } = useLocation()
  const bare = isBare(pathname)

  // Start each screen at the top, with a clear tab title.
  useEffect(() => {
    window.scrollTo(0, 0)
    const title = TITLES.find(([pattern]) => pattern.test(pathname))?.[1]
    document.title = title ? `${title} · NCL Deals` : 'NCL Deals'
  }, [pathname])

  return (
    <div className="app">
      {USE_MOCKS && !bare && <div className="demo-banner">Demo data: not real deals</div>}
      {CONFIG_ERROR && <div className="notice notice--error">{CONFIG_ERROR}</div>}
      <main className={bare ? 'app__main app__main--bare' : 'app__main'}>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<Tonight />} />
            <Route path="/week" element={<Week />} />
            <Route path="/saved" element={<Saved />} />
            <Route path="/deal/:id" element={<Deal />} />
            <Route path="/deal/:id/checkin" element={<Checkin />} />
            <Route path="/add" element={<AddDeal />} />
            <Route path="/venue" element={<VenueDashboard />} />
            <Route path="/admin" element={<Admin />} />
            <Route path="/about" element={<About />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      {!bare && <TabBar />}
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
      <Shell />
    </BrowserRouter>
  )
}
