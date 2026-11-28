import { CITY_LIST } from '../lib/cities'
import type { CitySlug } from '../types/api'

interface Props {
  value: CitySlug
  onChange: (city: CitySlug) => void
}

export function CitySwitch({ value, onChange }: Props) {
  return (
    <div className="segmented" role="group" aria-label="City">
      {CITY_LIST.map((city) => (
        <button
          key={city.slug}
          type="button"
          aria-pressed={value === city.slug}
          onClick={() => onChange(city.slug)}
        >
          {city.name}
        </button>
      ))}
    </div>
  )
}
