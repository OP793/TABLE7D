import { SocialTabs } from '../components/SocialTabs'
import { SocietiesSection } from '../components/SocietiesSection'
import { CITIES } from '../lib/cities'
import { useCity } from '../lib/city'

export default function Societies() {
  const { city } = useCity()

  return (
    <div className="page">
      <SocialTabs>
        <p className="page__subtitle">
          Society nights out coming up in {CITIES[city].name}. Search for your society, or post your own events.
        </p>
      </SocialTabs>

      <SocietiesSection />
    </div>
  )
}
