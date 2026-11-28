import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import { useEffect, useMemo } from 'react'
import { MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet'

const OSM_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

export interface CrawlMapVenue {
  id: string
  name: string
  lat: number
  lng: number
}

interface Props {
  /** Every venue with a deal tonight. */
  venues: CrawlMapVenue[]
  /** Chosen stops, in walking order. */
  stops: CrawlMapVenue[]
  center: [number, number]
  zoom: number
  onToggle: (id: string) => void
  className?: string
}

function stopIcon(n: number): L.DivIcon {
  return L.divIcon({
    className: 'crawl-pin-wrap',
    html: `<div class="crawl-pin">${n}</div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  })
}

const dotIcon = L.divIcon({
  className: 'crawl-pin-wrap',
  html: '<div class="crawl-dot"></div>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
})

/** Fit to the route once there is one, otherwise to all of tonight's venues. */
function FitView({ points, fallback, zoom }: { points: [number, number][]; fallback: [number, number]; zoom: number }) {
  const map = useMap()
  const key = points.map((p) => p.join(',')).join('|')
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      map.invalidateSize()
      // No animation: Leaflet throws if the map unmounts mid-zoom.
      if (points.length === 0) map.setView(fallback, zoom, { animate: false })
      else if (points.length === 1) map.setView(points[0], Math.max(zoom, 15), { animate: false })
      else map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 16, animate: false })
    })
    return () => window.cancelAnimationFrame(frame)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map])
  return null
}

/** Pub crawl map: numbered stops joined in walking order; other venues are dots you can tap to add. */
export function CrawlMap({ venues, stops, center, zoom, onToggle, className }: Props) {
  const stopIndex = useMemo(() => new Map(stops.map((s, i) => [s.id, i])), [stops])
  const line = useMemo<[number, number][]>(() => stops.map((s) => [s.lat, s.lng]), [stops])
  const fitPoints = stops.length > 0 ? line : venues.map((v) => [v.lat, v.lng] as [number, number])

  return (
    <div className={['deals-map', 'crawl-map', className ?? ''].filter(Boolean).join(' ')}>
      <MapContainer center={center} zoom={zoom} scrollWheelZoom attributionControl style={{ height: '100%', width: '100%' }}>
        <TileLayer url={OSM_URL} attribution={OSM_ATTRIBUTION} maxZoom={19} />
        <FitView points={fitPoints} fallback={center} zoom={zoom} />
        {line.length > 1 && <Polyline positions={line} pathOptions={{ className: 'crawl-line' }} interactive={false} />}
        {venues
          .filter((v) => !stopIndex.has(v.id))
          .map((v) => (
            <Marker
              key={v.id}
              position={[v.lat, v.lng]}
              icon={dotIcon}
              title={`Add ${v.name}`}
              eventHandlers={{ click: () => onToggle(v.id) }}
            >
              <Tooltip direction="top" offset={[0, -8]}>
                {v.name}: tap to add
              </Tooltip>
            </Marker>
          ))}
        {stops.map((s, i) => (
          <Marker
            key={s.id}
            position={[s.lat, s.lng]}
            icon={stopIcon(i + 1)}
            title={`Stop ${i + 1}: ${s.name}. Tap to remove`}
            zIndexOffset={1000}
            eventHandlers={{ click: () => onToggle(s.id) }}
          >
            <Tooltip direction="top" offset={[0, -14]}>
              {i + 1}. {s.name}
            </Tooltip>
          </Marker>
        ))}
      </MapContainer>
    </div>
  )
}
