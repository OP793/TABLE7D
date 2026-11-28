import { lazy, Suspense, type ComponentProps } from 'react'

// Leaflet is heavy, so the crawl map loads after the page shell.
const CrawlMap = lazy(() => import('./CrawlMap').then((m) => ({ default: m.CrawlMap })))

type Props = ComponentProps<typeof CrawlMap>

export function LazyCrawlMap(props: Props) {
  return (
    <Suspense fallback={<div className={['skeleton', 'deals-map', 'crawl-map', props.className ?? ''].join(' ')} aria-label="Loading map" />}>
      <CrawlMap {...props} />
    </Suspense>
  )
}
