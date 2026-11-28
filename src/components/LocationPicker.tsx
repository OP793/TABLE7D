import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import { useEffect } from 'react'
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet'

const PIN = L.divIcon({
  className: 'pin-wrap',
  html: '<div class="pin pin--new"><span>New venue</span></div>',
  iconSize: [0, 0],
  iconAnchor: [0, 0],
})

function ClickToPick({ onPick }: { onPick: (pos: [number, number]) => void }) {
  useMapEvents({
    click(event) {
      onPick([Number(event.latlng.lat.toFixed(6)), Number(event.latlng.lng.toFixed(6))])
    },
  })
  return null
}

function Recenter({ center, zoom }: { center: [number, number]; zoom: number }) {
  const map = useMap()
  useEffect(() => {
    map.setView(center, zoom, { animate: false })
  }, [center, zoom, map])
  return null
}

interface Props {
  center: [number, number]
  zoom: number
  value: [number, number] | null
  onChange: (pos: [number, number]) => void
}

/** Tap the map to choose a point. */
export function LocationPicker({ center, zoom, value, onChange }: Props) {
  return (
    <div className="deals-map location-picker">
      <MapContainer center={center} zoom={zoom} style={{ height: '100%', width: '100%' }}>
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          maxZoom={19}
        />
        <Recenter center={center} zoom={zoom} />
        <ClickToPick onPick={onChange} />
        {value && <Marker position={value} icon={PIN} interactive={false} />}
      </MapContainer>
    </div>
  )
}
