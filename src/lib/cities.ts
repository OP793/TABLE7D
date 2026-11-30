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
  brighton: {
    slug: 'brighton',
    name: 'Brighton',
    center: [50.8225, -0.1372],
    zoom: 14,
    live: true,
    areas: ['The Lanes', 'North Laine', 'Seafront', 'Kemptown', 'London Road'],
  },
  liverpool: {
    slug: 'liverpool',
    name: 'Liverpool',
    center: [53.4048, -2.9806],
    zoom: 14,
    live: true,
    areas: ['City Centre', 'Ropewalks', 'Baltic Triangle', 'Georgian Quarter', 'Smithdown Road'],
  },
  colchester: {
    slug: 'colchester',
    name: 'Colchester',
    center: [51.8895, 0.9025],
    zoom: 15,
    live: true,
    areas: ['Town Centre', 'High Street', "St Botolph's", 'Dutch Quarter', 'Wivenhoe'],
  },
}

export const CITY_LIST = Object.values(CITIES)

export function isCity(value: unknown): value is CitySlug {
  return typeof value === 'string' && Object.hasOwn(CITIES, value)
}
