import { lazy, Suspense, type ComponentProps } from 'react'

// Leaflet is the heaviest part of the app, so the map loads after the shell.
const DealsMap = lazy(() => import('./DealsMap').then((m) => ({ default: m.DealsMap })))

type Props = ComponentProps<typeof DealsMap>

export function LazyDealsMap(props: Props) {
  const className = ['skeleton', 'deals-map', props.compact ? 'deals-map--compact' : ''].filter(Boolean).join(' ')
  return (
    <Suspense fallback={<div className={className} aria-label="Loading map" />}>
      <DealsMap {...props} />
    </Suspense>
  )
}
