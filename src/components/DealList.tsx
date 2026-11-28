import type { DealRow } from '../types/api'
import { DealCard } from './DealCard'

interface Props {
  deals: DealRow[]
  userPos?: [number, number] | null
}

export function DealList({ deals, userPos }: Props) {
  const anyFeatured = deals.some((d) => d.featured)
  return (
    <div className="deal-list">
      {deals.map((deal) => (
        <DealCard key={deal.id} deal={deal} userPos={userPos} />
      ))}
      {anyFeatured && (
        <p className="deal-list__footnote">
          <span className="badge badge--featured">Featured</span> deals are paid for by the venue.
        </p>
      )}
    </div>
  )
}
