import type { DealKind } from '../lib/dealKind'

interface Props {
  kind: DealKind
  className?: string
  /** Read out by screen readers. Leave it out when the same word is shown next to the icon. */
  label?: string
}

/** The drink is filled in lightly, in the icon's own colour, so the colour reads at a glance. */
const LIQUID = { fill: 'currentColor', fillOpacity: 0.3, stroke: 'none' } as const

function Shapes({ kind }: { kind: DealKind }) {
  switch (kind) {
    case 'beer': // a pint glass with a head on it
      return (
        <>
          <path d="M6.05 8.5h11.9l-1.35 11.7H7.4Z" {...LIQUID} />
          <path d="M5.5 3h13l-1.9 17.2a1 1 0 0 1-1 .8H8.4a1 1 0 0 1-1-.8Z" />
          <path d="M6.05 8.5h11.9" />
        </>
      )
    case 'cider': // a curved cider glass (the deal's text already says it's cider)
      return (
        <>
          <path
            d="M7.15 8h9.7c-.1 2-.4 4-.9 5.8-.4 1.9-.9 4.1-1.3 5.9a.8.8 0 0 1-.8.6h-3.65a.8.8 0 0 1-.8-.6c-.4-1.8-.9-4-1.3-5.9C7.6 12 7.3 10 7.15 8Z"
            {...LIQUID}
          />
          <path d="M6.8 3h10.4c.4 4 .3 7.8-.6 11.3-.5 2-1 4.3-1.4 6a1 1 0 0 1-1 .7H10a1 1 0 0 1-1-.7c-.4-1.7-.9-4-1.4-6C6.5 10.8 6.4 7 6.8 3Z" />
          <path d="M7.15 8h9.7" />
        </>
      )
    case 'cocktails': // a cocktail glass with an olive on a stick
      return (
        <>
          <path d="M6.4 7.5h11.2L12 13.5Z" {...LIQUID} />
          <path d="M4 5h16l-8 8.5Z" />
          <path d="M12 13.5V20M8.5 20.5h7" />
          <path d="M16.8 2.2 14 8.6" />
          <circle cx="14.6" cy="7.2" r="1.3" />
        </>
      )
    case 'shots': // two shot glasses raised for a toast
      return (
        <>
          <path d="M3.75 12.5h6.5l-.55 7.3H4.3Z" {...LIQUID} />
          <path d="M13.75 12.5h6.5l-.55 7.3h-5.4Z" {...LIQUID} />
          <path d="M3.5 9h7l-.8 10.2a.8.8 0 0 1-.8.8H5.1a.8.8 0 0 1-.8-.8Z" />
          <path d="M13.5 9h7l-.8 10.2a.8.8 0 0 1-.8.8h-3.8a.8.8 0 0 1-.8-.8Z" />
          <path d="M7 3.5v2.5M12 2.5v3M17 3.5v2.5" />
        </>
      )
    case 'drink': // a tumbler with ice: spirits, mixers and other drinks
      return (
        <>
          <path d="M6.05 11h11.9l-.95 9.2H7Z" {...LIQUID} />
          <path d="M5.5 6h13l-1.4 14.2a1 1 0 0 1-1 .8H7.9a1 1 0 0 1-1-.8Z" />
          <rect x="9" y="9.5" width="5" height="5" rx="1" transform="rotate(-12 11.5 12)" />
          <path d="M15.8 2.5 13.6 9.5" />
        </>
      )
    case 'food': // a fork and a knife
      return (
        <>
          <path d="M6.5 3v5.5a2.5 2.5 0 0 0 5 0V3M9 3v5M9 11v10" />
          <path d="M17.5 21V3c-2 1-3.5 3.5-3.5 7.5V14h3.5" />
        </>
      )
    case 'entry': // a ticket
      return (
        <>
          <path d="M3.5 7.5A1.5 1.5 0 0 1 5 6h14a1.5 1.5 0 0 1 1.5 1.5V10a2 2 0 0 0 0 4v2.5A1.5 1.5 0 0 1 19 18H5a1.5 1.5 0 0 1-1.5-1.5V14a2 2 0 0 0 0-4Z" />
          <path d="M15 7v10" strokeDasharray="1.5 2" />
        </>
      )
    case 'other': // a star
      return <path d="m12 3.5 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8Z" />
  }
}

/** What a deal is for, as an icon in that drink's colour (see .deal-icon--* in deals.css). */
export function DealIcon({ kind, className, label }: Props) {
  return (
    <svg
      className={['deal-icon', `deal-icon--${kind}`, className].filter(Boolean).join(' ')}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      <Shapes kind={kind} />
    </svg>
  )
}
