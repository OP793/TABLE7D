import { CITIES } from '../lib/cities'
import { useCity } from '../lib/city'

/** Shown instead of deals for a city that isn't live yet. */
export function CityNotLive() {
  const { city, setCity } = useCity()
  return (
    <section className="city-next" role="status">
      <h2 className="city-next__title">{CITIES[city].name} is coming soon</h2>
      <p>We're starting in Newcastle. {CITIES[city].name} deals are coming soon.</p>
      <button type="button" className="btn btn--primary btn--lg" onClick={() => setCity('newcastle')}>
        Show me Newcastle
      </button>
    </section>
  )
}
