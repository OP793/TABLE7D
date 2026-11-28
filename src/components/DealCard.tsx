import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { logView } from '../lib/api'
import { hasCoords } from '../lib/deals'
import { confirmedAgo, distanceKm, formatDistance, formatPrice, timeWindow } from '../lib/format'
import type { DealRow } from '../types/api'

interface Props {
  deal: DealRow
  userPos?: [number, number] | null
  /** Extra line, e.g. the day for saved deals. */
  note?: string
  /** Log a 'view' when the card is on screen (default true). */
  trackView?: boolean
  /** Called with the venue id while the card is hovered or focused (null when it leaves). */
  onHover?: (venueId: string | null) => void
}

export function DealCard({ deal, userPos, note, trackView = true, onHover }: Props) {
  const ref = useRef<HTMLAnchorElement>(null)

  useEffect(() => {
    const node = ref.current
    if (!trackView || !node || !('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          logView(deal.id)
          observer.disconnect()
        }
      },
      { threshold: 0.6 },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [deal.id, trackView])

  const price = formatPrice(deal.price_pence)
  const stale = deal.days_since_confirmed >= 14

  return (
    <Link
      ref={ref}
      to={`/deal/${deal.id}`}
      className={deal.featured ? 'deal-card deal-card--featured' : 'deal-card'}
      onMouseEnter={onHover && (() => onHover(deal.venue_id))}
      onMouseLeave={onHover && (() => onHover(null))}
      onFocus={onHover && (() => onHover(deal.venue_id))}
      onBlur={onHover && (() => onHover(null))}
    >
      <div className="deal-card__top">
        <span className="deal-card__venue">{deal.venue_name}</span>
        <span className="deal-card__badges">
          {deal.featured && <span className="badge badge--featured">Featured</span>}
          {deal.live_now && <span className="badge badge--live">Live now</span>}
        </span>
      </div>
      <div className="deal-card__main">
        <h3 className="deal-card__title">{deal.title}</h3>
        {price && <span className="deal-card__price">{price}</span>}
      </div>
      <div className="deal-card__meta">
        <span>{timeWindow(deal.start_time, deal.end_time)}</span>
        <span aria-hidden="true">·</span>
        <span>{deal.area}</span>
        {userPos && hasCoords(deal) && (
          <>
            <span aria-hidden="true">·</span>
            <span>{formatDistance(distanceKm(userPos, [deal.lat, deal.lng]))}</span>
          </>
        )}
      </div>
      <div className={stale ? 'deal-card__confirmed deal-card__confirmed--stale' : 'deal-card__confirmed'}>
        {note ? `${note} · ` : ''}
        {confirmedAgo(deal.days_since_confirmed)}
      </div>
    </Link>
  )
}
