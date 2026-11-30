import type { DealRow } from '../types/api'

/** What a deal is mainly for, which picks the icon (and its colour) on deal cards. */
export type DealKind = 'shots' | 'cocktails' | 'cider' | 'beer' | 'drink' | 'food' | 'entry' | 'other'

export const DEAL_KIND_LABELS: Record<DealKind, string> = {
  shots: 'Shots',
  cocktails: 'Cocktails',
  cider: 'Cider',
  beer: 'Beer',
  drink: 'Drinks',
  food: 'Food',
  entry: 'Entry',
  other: 'Other',
}

// Checked in this order, so "pint of cider" is cider and "£3 shots & bombs" is shots.
const DRINKS: [DealKind, RegExp][] = [
  ['shots', /\bshots?\b|j(?:ä|a)ger|\bj-?bombs?\b|\bbombs?\b|sambuca|aftershock|slammers?/],
  ['cocktails', /cocktails?|margaritas?|mojitos?|martinis?|daiquiris?|pornstar|spritz|cosmopolitans?|pi(?:ñ|n)a coladas?/],
  ['cider', /ciders?|strongbow|thatchers|kopparberg|rekorderlig|old mout|magners|somersby/],
  ['beer', /\bpints?\b|\bbeers?\b|lagers?|\bales?\b|\bipas?\b|\bstouts?\b|guinness|heineken|beck'?s|peroni|moretti|carling|coors|stella|madri|camden|\bhalves\b|\bhalf of\b/],
]

function drinkIn(text: string | null | undefined): DealKind | null {
  if (!text) return null
  const lower = text.toLowerCase()
  for (const [kind, pattern] of DRINKS) if (pattern.test(lower)) return kind
  return null
}

/**
 * Food and entry deals keep their category. Drinks (and "other" deals that turn out to be
 * drinks) are read from the title first, then the items, then the description, so a deal
 * is named by what it says up front.
 */
export function dealKind(deal: Pick<DealRow, 'category' | 'title' | 'items' | 'description'>): DealKind {
  if (deal.category === 'food' || deal.category === 'entry') return deal.category
  const drink = drinkIn(deal.title) ?? drinkIn(deal.items.join(' ')) ?? drinkIn(deal.description)
  if (drink) return drink
  return deal.category === 'drinks' ? 'drink' : 'other'
}
