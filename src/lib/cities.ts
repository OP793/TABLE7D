import type { CitySlug } from '../types/api'

export interface CityConfig {
  slug: CitySlug
  name: string
  center: [number, number]
  zoom: number
  /** Deals are live here. Other cities show a "coming next" message. */
  live: boolean
  /** Suggested area chips; areas found in the data are added too. */
  areas: string[]
}

export const CITIES: Record<CitySlug, CityConfig> = {
  newcastle: {
    slug: 'newcastle',
    name: 'Newcastle',
    center: [54.9738, -1.6085],
    zoom: 14,
    live: true,
    areas: ['City Centre', 'Haymarket', 'Jesmond', 'Ouseburn', 'Quayside', 'Heaton'],
  },
  durham: {
    slug: 'durham',
    name: 'Durham',
    center: [54.7768, -1.5752],
    zoom: 15,
    live: false,
    areas: ['Market Place', 'Viaduct', 'Elvet', 'Claypath'],
  },
}

export const CITY_LIST = Object.values(CITIES)

export function isCity(value: unknown): value is CitySlug {
  return value === 'newcastle' || value === 'durham'
}
