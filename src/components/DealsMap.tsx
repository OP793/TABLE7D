import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import { useEffect, useMemo } from 'react'
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet'
import { Link } from 'react-router'
import { hasCoords } from '../lib/deals'
import { groupOffers, offerTitles } from '../lib/offers'
import { formatPrice, timeWindow } from '../lib/format'
import type { DealRow } from '../types/api'

const OSM_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

interface VenueGroup {
  venueId: string
  name: string
  area: string
  lat: number
  lng: number
  deals: DealRow[]
}

function groupByVenue(deals: DealRow[]): VenueGroup[] {
  const groups = new Map<string, VenueGroup>()
  // Venues without coordinates can't be placed on the map.
  for (const deal of deals.filter(hasCoords)) {
    const group = groups.get(deal.venue_id)
    if (group) group.deals.push(deal)
    else
      groups.set(deal.venue_id, {
        venueId: deal.venue_id,
        name: deal.venue_name,
        area: deal.area,
        lat: deal.lat,
        lng: deal.lng,
        deals: [deal],
      })
  }
  return [...groups.values()]
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

function pinIcon(group: VenueGroup, highlighted = false): L.DivIcon {
  const priced = group.deals.filter((d) => d.price_pence !== null).sort((a, b) => a.price_pence! - b.price_pence!)
  const label = priced.length ? formatPrice(priced[0].price_pence) : 'Deal'
  // Deals at the same time count once: they're one set of offers.
  const sets = groupOffers(group.deals).length
  const extra = sets > 1 ? `<small>+${sets - 1}</small>` : ''
  const live = group.deals.some((d) => d.live_now)
  const featured = group.deals.some((d) => d.featured)
  const classes = ['pin', live ? 'pin--live' : '', featured ? 'pin--featured' : '', highlighted ? 'pin--hover' : '']
    .filter(Boolean)
    .join(' ')
  return L.divIcon({
    className: 'pin-wrap',
    html: `<div class="${classes}"><span>${escapeHtml(label)}</span>${extra}</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    popupAnchor: [0, -36],
  })
}

/** Fit the map to the markers when the set of venues changes. */
function FitToMarkers({ points, fallback, zoom }: { points: [number, number][]; fallback: [number, number]; zoom: number }) {
  const map = useMap()
  const key = points.map((p) => p.join(',')).join('|')
  useEffect(() => {
    // Wait a frame so the container has its final size, then fit.
    const frame = window.requestAnimationFrame(() => {
      map.invalidateSize()
      // No animation: if the map unmounts mid-zoom (fast navigation), Leaflet throws.
      if (points.length === 0) map.setView(fallback, zoom, { animate: false })
      else if (points.length === 1) map.setView(points[0], Math.max(zoom, 15), { animate: false })
      else map.fitBounds(L.latLngBounds(points), { padding: [56, 56], maxZoom: 16, animate: false })
    })
    return () => window.cancelAnimationFrame(frame)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map])
  return null
}

/** Leaflet needs a nudge when its container changes size (e.g. toggling views). */
function InvalidateOnResize() {
  const map = useMap()
  useEffect(() => {
    const timer = window.setTimeout(() => map.invalidateSize(), 50)
    return () => window.clearTimeout(timer)
  }, [map])
  return null
}

interface Props {
  deals: DealRow[]
  center: [number, number]
  zoom: number
  /** Small, non-interactive-ish map for the deal page. */
  compact?: boolean
  className?: string
  /** Venue to highlight, e.g. while its card is hovered in the list. */
  highlightVenueId?: string | null
}

/** Map of deals. The only markers are price pins for venues. */
export function DealsMap({ deals, center, zoom, compact = false, className, highlightVenueId }: Props) {
  const groups = useMemo(() => groupByVenue(deals), [deals])
  const points = useMemo<[number, number][]>(() => groups.map((g) => [g.lat, g.lng] as [number, number]), [groups])

  return (
    <div className={['deals-map', compact ? 'deals-map--compact' : '', className ?? ''].filter(Boolean).join(' ')}>
      <MapContainer
        center={center}
        zoom={zoom}
        scrollWheelZoom={!compact}
        dragging={!compact || !L.Browser.mobile}
        zoomControl={!compact}
        attributionControl
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer url={OSM_URL} attribution={OSM_ATTRIBUTION} maxZoom={19} />
        <FitToMarkers points={points} fallback={center} zoom={zoom} />
        <InvalidateOnResize />
        {groups.map((group) =>
          compact ? (
            <Marker key={group.venueId} position={[group.lat, group.lng]} icon={pinIcon(group)} interactive={false} />
          ) : (
            <Marker
              key={group.venueId}
              position={[group.lat, group.lng]}
              icon={pinIcon(group, group.venueId === highlightVenueId)}
              title={group.name}
              riseOnHover
              zIndexOffset={
                group.venueId === highlightVenueId
                  ? 3000
                  : group.deals.some((d) => d.live_now)
                    ? 1000
                    : group.deals.some((d) => d.featured)
                      ? 500
                      : 0
              }
            >
              <Popup className="deal-popup" closeButton={false} autoPanPaddingTopLeft={[16, 80]}>
                <div className="deal-popup__venue">{group.name}</div>
                <div className="deal-popup__area">{group.area}</div>
                <ul className="deal-popup__deals">
                  {groupOffers(group.deals).map((offers) => {
                    const deal = offers[0]
                    const { heading, titles } = offerTitles(offers)
                    return (
                    <li key={deal.id}>
                      <Link to={`/deal/${deal.id}`} className="deal-popup__deal">
                        <span className="deal-popup__title">{heading}</span>
                        {offers.length > 1 && <span className="deal-popup__offers">{titles.join(' · ')}</span>}
                        <span className="deal-popup__meta">
                          {offers.some((d) => d.featured) && <span className="badge badge--featured">Featured</span>}
                          {deal.live_now && <span className="badge badge--live">Live now</span>}
                          <span>{timeWindow(deal.start_time, deal.end_time)}</span>
                          {deal.price_pence !== null && (
                            <strong>
                              {offers.length > 1 && offers.some((d) => d.price_pence !== deal.price_pence) && 'from '}
                              {formatPrice(deal.price_pence)}
                            </strong>
                          )}
                        </span>
                        <span className="deal-popup__cta">{offers.length > 1 ? 'See deals ›' : 'See deal ›'}</span>
                      </Link>
                    </li>
                    )
                  })}
                </ul>
              </Popup>
            </Marker>
          ),
        )}
      </MapContainer>
    </div>
  )
}
