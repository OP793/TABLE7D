import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { LazyDealsMap } from '../components/LazyDealsMap'
import { Empty, ErrorState, Loading } from '../components/States'
import { confirmDeal, errorMessage, knownDeals, logView } from '../lib/api'
import {
  CATEGORY_LABELS,
  confirmedAgo,
  daysLabel,
  formatPrice,
  formatTime,
  parseLocalDate,
  timeWindow,
} from '../lib/format'
import { getConfirmAnswer, setConfirmAnswer } from '../lib/storage'
import { hasCoords } from '../lib/deals'
import { offersWith, offerTitles } from '../lib/offers'
import { useDeal } from '../lib/useDeal'

function BackButton() {
  const navigate = useNavigate()
  return (
    <button
      type="button"
      className="back-button"
      onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
    >
      <span aria-hidden="true">‹</span> Back
    </button>
  )
}

export default function Deal() {
  const { id } = useParams()
  const { deal, loading, error, notFound, reload } = useDeal(id)
  const [answer, setAnswer] = useState(() => (id ? getConfirmAnswer(id) : null))
  const [confirming, setConfirming] = useState(false)
  const [confirmError, setConfirmError] = useState<string | null>(null)

  useEffect(() => {
    if (deal) logView(deal.id)
  }, [deal])

  if (!deal) {
    if (loading) return <Loading label="Loading deal…" />
    return (
      <div className="page">
        <BackButton />
        {error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : notFound ? (
          <Empty title="This deal isn't listed any more.">
            <Link to="/" className="btn btn--primary">
              See tonight's deals
            </Link>
          </Empty>
        ) : null}
      </div>
    )
  }

  const price = formatPrice(deal.price_pence)
  // Other deals at this venue at the same time are shown as one set; this page is for one of them.
  const offers = offersWith(deal, knownDeals())
  const { heading, titles } = offerTitles(offers)

  async function onConfirm(stillOn: boolean) {
    if (!deal) return
    setConfirming(true)
    setConfirmError(null)
    try {
      await confirmDeal(deal.id, stillOn)
      const value = stillOn ? 'yes' : 'ended'
      setConfirmAnswer(deal.id, value)
      setAnswer(value)
    } catch (err) {
      setConfirmError(errorMessage(err))
    } finally {
      setConfirming(false)
    }
  }

  // Directions by coordinates when the venue has them, otherwise by name.
  const directions = hasCoords(deal)
    ? `https://www.google.com/maps/dir/?api=1&destination=${deal.lat},${deal.lng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${deal.venue_name} ${deal.area}`.trim())}`

  return (
    <div className="page deal">
      <BackButton />

      <div className="deal__layout">
        <header className="deal__head">
          <div className="deal__badges">
            {deal.featured && <span className="badge badge--featured">Featured</span>}
            {deal.live_now && <span className="badge badge--live">Live now</span>}
            <span className="badge badge--muted">{CATEGORY_LABELS[deal.category]}</span>
          </div>
          <p className="deal__venue">
            {deal.venue_name} <span>· {deal.area}</span>
          </p>
          <h1 className="deal__title">{heading}</h1>
          {offers.length > 1 && (
            <nav className="deal__offers" aria-label="Deals at the same time">
              {offers.map((d, i) => (
                <Link
                  key={d.id}
                  to={`/deal/${d.id}`}
                  replace
                  className="deal__offer"
                  aria-current={d.id === deal.id ? 'true' : undefined}
                >
                  <span>{titles[i]}</span>
                  {d.price_pence !== null && <strong>{formatPrice(d.price_pence)}</strong>}
                </Link>
              ))}
            </nav>
          )}
        </header>

        <aside className="deal__aside">
          <div className="card deal__action">
            {price && <p className="deal__price">{price}</p>}
            <p className="deal__when">
              {timeWindow(deal.start_time, deal.end_time)}
              {deal.live_now ? (
                <span className="tonight__live"> · on now</span>
              ) : (
                <span> · starts {formatTime(deal.start_time)}</span>
              )}
            </p>
            <Link to={`/deal/${deal.id}/checkin`} className="btn btn--primary btn--lg btn--block">
              Show at the bar
            </Link>
            <p className="deal__how">You'll get a 4-digit code. Show it to the staff and they'll type it in.</p>
          </div>

          <div className="deal__map">
            {hasCoords(deal) && <LazyDealsMap deals={[deal]} center={[deal.lat, deal.lng]} zoom={16} compact />}
            <a className="btn btn--ghost btn--block" href={directions} target="_blank" rel="noreferrer">
              Directions to {deal.venue_name}
            </a>
          </div>
        </aside>

        <div className="deal__body">
          <section className="deal__facts card">
            <div>
              <span className="deal__label">When</span>
              <span>
                {daysLabel(deal.days_of_week)}, {timeWindow(deal.start_time, deal.end_time)}
              </span>
            </div>
            {deal.items.length > 0 && (
              <div>
                <span className="deal__label">Includes</span>
                <span>{deal.items.join(', ')}</span>
              </div>
            )}
            {deal.valid_until && (
              <div>
                <span className="deal__label">Until</span>
                <span>
                  {parseLocalDate(deal.valid_until).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}
                </span>
              </div>
            )}
            {deal.description && <p className="deal__description">{deal.description}</p>}
          </section>

          {deal.featured && (
            <p className="deal__featured-note">
              <span className="badge badge--featured">Featured</span> The venue paid to feature this deal.
            </p>
          )}

          <section className="card still-on" aria-live="polite">
            <p className="still-on__question">
              Is this deal still on? <span>{confirmedAgo(deal.days_since_confirmed)}</span>
            </p>
            {answer ? (
              <p className="still-on__thanks">
                {answer === 'yes' ? 'Thanks for confirming.' : "Thanks. We'll check it with the venue."}
              </p>
            ) : (
              <div className="still-on__buttons">
                <button type="button" className="btn" disabled={confirming} onClick={() => onConfirm(true)}>
                  Yes, still on
                </button>
                <button type="button" className="btn btn--ghost" disabled={confirming} onClick={() => onConfirm(false)}>
                  It's ended
                </button>
              </div>
            )}
            {confirmError && <p className="notice notice--error">{confirmError}</p>}
          </section>

          {deal.category === 'drinks' && (
            <p className="deal__responsible">
              Know your limits.{' '}
              <a href="https://www.drinkaware.co.uk" target="_blank" rel="noreferrer">
                drinkaware.co.uk
              </a>
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
