import { useState } from 'react'
import { Link } from 'react-router'
import { DealCard } from '../components/DealCard'
import { Empty } from '../components/States'
import { daysLabel } from '../lib/format'
import { getSaved } from '../lib/storage'

export default function Saved() {
  const [saved] = useState(getSaved)

  return (
    <div className="page">
      <header>
        <h1 className="page__title">Saved deals</h1>
        <p className="page__subtitle">Kept on this device only.</p>
      </header>
      {saved.length === 0 ? (
        <Empty title="No saved deals yet.">
          <p>Choose "Save for later" on a deal to keep it here.</p>
          <Link to="/" className="btn btn--primary">
            See tonight's deals
          </Link>
        </Empty>
      ) : (
        <div className="deal-list deal-list--grid">
          {saved.map((deal) => (
            // Saved copies can be out of date, so don't claim "Live now".
            <DealCard key={deal.id} deal={{ ...deal, live_now: false }} note={daysLabel(deal.days_of_week)} trackView={false} />
          ))}
        </div>
      )}
    </div>
  )
}
