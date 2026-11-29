import type { DealRow } from '../types/api'
import { groupOffers } from '../lib/offers'
import { DealCard } from './DealCard'

interface Props {
  deals: DealRow[]
  userPos?: [number, number] | null
  /** 'grid' fills the width with columns; 'stack' is a single column (next to a map). */
  layout?: 'grid' | 'stack'
  onHover?: (venueId: string | null) => void
}

export function DealList({ deals, userPos, layout = 'grid', onHover }: Props) {
  const anyFeatured = deals.some((d) => d.featured)
  return (
    <div className={`deal-list deal-list--${layout}`}>
      {groupOffers(deals).map((offers) => (
        <DealCard key={offers[0].id} offers={offers} userPos={userPos} onHover={onHover} />
      ))}
      {anyFeatured && (
        <p className="deal-list__footnote">
          <span className="badge badge--featured">Featured</span> deals are paid for by the venue.
        </p>
      )}
    </div>
  )
}
