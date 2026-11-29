import type { DealRow } from '../types/api'

/** Deals at one venue on the same days at the same times are one thing to students: a set of offers. */
export function offerKey(deal: DealRow): string {
  return [
    deal.venue_id,
    [...deal.days_of_week].sort((a, b) => a - b).join(','),
    deal.start_time.slice(0, 5),
    (deal.end_time ?? '').slice(0, 5),
  ].join('|')
}

const byPrice = (a: DealRow, b: DealRow) =>
  (a.price_pence ?? Number.POSITIVE_INFINITY) - (b.price_pence ?? Number.POSITIVE_INFINITY)

/**
 * Groups already-sorted deals into offer sets. Each set sits where its first deal was, and its
 * offers are cheapest first. Most sets have one offer.
 */
export function groupOffers(deals: DealRow[]): DealRow[][] {
  const groups = new Map<string, DealRow[]>()
  for (const deal of deals) {
    const key = offerKey(deal)
    const group = groups.get(key)
    if (group) group.push(deal)
    else groups.set(key, [deal])
  }
  return [...groups.values()].map((g) => (g.length > 1 ? [...g].sort(byPrice) : g))
}

/** The other offers at the same venue and time as this deal, from a list of deals. */
export function offersWith(deal: DealRow, deals: Iterable<DealRow>): DealRow[] {
  const key = offerKey(deal)
  const offers = new Map<string, DealRow>([[deal.id, deal]])
  for (const d of deals) if (offerKey(d) === key) offers.set(d.id, d)
  return [...offers.values()].sort(byPrice)
}

/** "Skint Thursdays" when every offer is titled "Skint Thursdays: …", otherwise null. */
function sharedName(offers: DealRow[]): string | null {
  const names = offers.map((d) => /^(.{2,60}?):\s+\S/.exec(d.title)?.[1] ?? null)
  return names[0] && names.every((n) => n === names[0]) ? names[0] : null
}

/** The heading for a set of offers, and each offer's title without the shared name. */
export function offerTitles(offers: DealRow[]): { heading: string; titles: string[] } {
  if (offers.length === 1) return { heading: offers[0].title, titles: [offers[0].title] }
  const name = sharedName(offers)
  return {
    heading: name ?? `${offers.length} deals`,
    titles: offers.map((d) => (name ? d.title.slice(d.title.indexOf(':') + 1).trim() : d.title)),
  }
}
