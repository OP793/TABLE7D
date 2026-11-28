import { useState } from 'react'
import { api } from '../lib/api'

/** Signed in, but this account can't use the page. */
export function NoAccess({ message }: { message: string }) {
  const [busy, setBusy] = useState(false)
  return (
    <div className="page">
      <div className="state">
        <p className="state__title">{message}</p>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            api.signOut().finally(() => setBusy(false))
          }}
        >
          Log out
        </button>
      </div>
    </div>
  )
}
