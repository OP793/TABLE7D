import { useState } from 'react'
import { useInstall } from '../lib/install'
import { getInstallDismissedAt, setInstallDismissedAt } from '../lib/storage'

/** Closed banners come back after this long. */
const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-label="Share">
      <path d="M12 3v12M8 7l4-4 4 4" />
      <path d="M7 11H6a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-1" />
    </svg>
  )
}

/** Phones only: offers to put NorBea on the home screen so it opens like an app. */
export function InstallBanner() {
  const { mode, install } = useInstall()
  const [hidden, setHidden] = useState(() => Date.now() - getInstallDismissedAt() < SNOOZE_MS)
  const [showSteps, setShowSteps] = useState(false)

  if (!mode || hidden) return null

  function close() {
    setInstallDismissedAt(Date.now())
    setHidden(true)
  }

  return (
    <aside className="install-banner" aria-label="Add NorBea to your home screen">
      <div className="install-banner__row">
        <img className="install-banner__icon" src="/pwa-192.png" alt="" width="40" height="40" />
        <div className="install-banner__text">
          <strong>Add NorBea to your home screen</strong>
          <span>Opens like an app, straight to tonight's deals.</span>
        </div>
        {mode === 'prompt' ? (
          <button type="button" className="btn btn--primary btn--small" onClick={() => void install()}>
            Add
          </button>
        ) : (
          <button
            type="button"
            className="btn btn--primary btn--small"
            aria-expanded={showSteps}
            onClick={() => setShowSteps((s) => !s)}
          >
            How
          </button>
        )}
        <button type="button" className="install-banner__close" aria-label="Not now" onClick={close}>
          ×
        </button>
      </div>
      {mode === 'ios' && showSteps && (
        <ol className="install-banner__steps">
          <li>
            Tap <ShareIcon /> Share, in Safari's bottom bar (or at the top on an iPad).
          </li>
          <li>
            Scroll down and tap <strong>Add to Home Screen</strong>.
          </li>
          <li>
            Tap <strong>Add</strong>.
          </li>
        </ol>
      )}
    </aside>
  )
}
