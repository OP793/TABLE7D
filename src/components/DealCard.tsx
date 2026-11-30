import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { logView } from '../lib/api'
import { DEAL_KIND_LABELS, dealKind } from '../lib/dealKind'
import { hasCoords } from '../lib/deals'
import { offerTitles } from '../lib/offers'
import { confirmedAgo, distanceKm, formatDistance, formatPrice, timeWindow } from '../lib/format'
import type { DealRow } from '../types/api'
import { DealIcon } from './DealIcon'

interface Props {
  /** One deal, or several at the same venue and time, cheapest first (see groupOffers). */
  offers: DealRow[]
  userPos?: [number, number] | null
  /** Called with the venue id while the card is hovered or focused (null when it leaves). */
  onHover?: (venueId: string | null) => void
}

function ClockIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" strokeLinecap="round" />
    </svg>
  )
}

function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" strokeLinejoin="round" />
      <circle cx="12" cy="9.5" r="2.5" />
    </svg>
  )
}

export function DealCard({ offers, userPos, onHover }: Props) {
  const deal = offers[0]
  const ids = offers.map((d) => d.id).join(',')
  const ref = useRef<HTMLAnchorElement>(null)

  useEffect(() => {
    const node = ref.current
    if (!node || !('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          for (const id of ids.split(',')) logView(id)
          observer.disconnect()
        }
      },
      { threshold: 0.6 },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [ids])

  const many = offers.length > 1
  const { heading, titles } = offerTitles(offers)
  // Cheapest first, so the tile shows the lowest price ("from" when the others cost more).
  const price = formatPrice(deal.price_pence)
  const from = many && price && offers.some((d) => d.price_pence !== deal.price_pence)
  // The tile's icon follows the deal its price comes from (the cheapest).
  const kind = dealKind(deal)
  const kindLabel = DEAL_KIND_LABELS[kind]
  const featured = offers.some((d) => d.featured)
  const confirmedDays = Math.min(...offers.map((d) => d.days_since_confirmed))
  const stale = confirmedDays >= 14
  const classes = ['deal-card', featured && 'deal-card--featured', deal.live_now && 'deal-card--live']
    .filter(Boolean)
    .join(' ')

  return (
    <Link
      ref={ref}
      to={`/deal/${deal.id}`}
      className={classes}
      onMouseEnter={onHover && (() => onHover(deal.venue_id))}
      onMouseLeave={onHover && (() => onHover(null))}
      onFocus={onHover && (() => onHover(deal.venue_id))}
      onBlur={onHover && (() => onHover(null))}
    >
      <div className={`deal-card__tile deal-card__tile--${kind}`}>
        <DealIcon kind={kind} className="deal-card__icon" label={kindLabel} />
        {from && <span className="deal-card__category">from</span>}
        {price ? (
          <span className="deal-card__price">{price}</span>
        ) : (
          // The icon already names it for screen readers. Phones hide this word (too wide).
          <span className="deal-card__category deal-card__kind" aria-hidden="true">
            {kindLabel}
          </span>
        )}
        {many && <span className="deal-card__category">{offers.length} deals</span>}
      </div>

      <div className="deal-card__body">
        {(deal.live_now || featured) && (
          <div className="deal-card__badges">
            {deal.live_now && <span className="badge badge--live">Live now</span>}
            {featured && <span className="badge badge--featured">Featured</span>}
          </div>
        )}
        <h3 className="deal-card__title">{heading}</h3>
        {many && (
          <ul className="deal-card__offers">
            {offers.map((d, i) => (
              <li key={d.id}>{titles[i]}</li>
            ))}
          </ul>
        )}
        <p className="deal-card__venue">{deal.venue_name}</p>
        <div className="deal-card__meta">
          <span>
            <ClockIcon /> {timeWindow(deal.start_time, deal.end_time)}
          </span>
          {deal.area && (
            <span>
              <PinIcon /> {deal.area}
              {userPos && hasCoords(deal) && ` · ${formatDistance(distanceKm(userPos, [deal.lat, deal.lng]))}`}
            </span>
          )}
        </div>
        <p className={stale ? 'deal-card__confirmed deal-card__confirmed--stale' : 'deal-card__confirmed'}>
          {confirmedAgo(confirmedDays)}
        </p>
      </div>

      <span className="deal-card__go" aria-hidden="true">
        ›
      </span>
    </Link>
  )
}
