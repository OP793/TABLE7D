// "Add to home screen": works out whether this phone can install the site, and how.
// - Chrome, Edge and Samsung Internet on Android fire `beforeinstallprompt`; we keep the event so
//   the banner's button can show the browser's own install prompt.
// - iPhones and iPads have no prompt: the banner shows the Share → Add to Home Screen steps instead.
// - Anywhere else (already installed, in-app browsers, Firefox) the banner stays hidden.
import { useEffect, useState } from 'react'

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: InstallPromptEvent | null = null
let installed = false
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((fn) => fn())

// Listen from the moment the app loads: the event can fire before the banner mounts.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault() // We show our own banner instead of the browser's mini bar.
    deferred = event as InstallPromptEvent
    notify()
  })
  window.addEventListener('appinstalled', () => {
    installed = true
    deferred = null
    notify()
  })
}

/** Opened from the home screen already. */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

/** iPhone or iPad (iPadOS reports itself as a Mac with a touch screen). */
function isIos(): boolean {
  const ua = navigator.userAgent
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
}

/** Instagram, Facebook, Snapchat, TikTok etc. open links in their own browser, which can't install. */
function isInAppBrowser(): boolean {
  return /FBAN|FBAV|Instagram|Snapchat|musical_ly|TikTok|Line\/|LinkedInApp/i.test(navigator.userAgent)
}

export type InstallMode = 'prompt' | 'ios' | null

export function useInstall(): { mode: InstallMode; install: () => Promise<boolean> } {
  const [, rerender] = useState(0)
  useEffect(() => {
    const fn = () => rerender((n) => n + 1)
    listeners.add(fn)
    return () => {
      listeners.delete(fn)
    }
  }, [])

  let mode: InstallMode = null
  if (!installed && !isStandalone() && !isInAppBrowser()) {
    if (deferred) mode = 'prompt'
    else if (isIos()) mode = 'ios'
  }

  async function install(): Promise<boolean> {
    const event = deferred
    if (!event) return false
    deferred = null // A prompt can only be shown once.
    await event.prompt()
    const { outcome } = await event.userChoice
    if (outcome === 'accepted') installed = true
    notify()
    return outcome === 'accepted'
  }

  return { mode, install }
}
