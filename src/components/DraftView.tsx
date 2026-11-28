import { FLAG_LABELS } from '../lib/backendMap'
import { CATEGORY_LABELS, daysLabel, formatPrice, timeWindow } from '../lib/format'
import type { ComplianceFlag, DealDraft } from '../types/api'

/** The backend sends flag codes (e.g. not_fixed_price); show them in plain English. */
export function flagText(flag: ComplianceFlag): string {
  if (typeof flag === 'string') return FLAG_LABELS[flag] ?? flag
  return flag.message ?? (flag.code ? (FLAG_LABELS[flag.code] ?? flag.code) : 'Needs a check')
}

/** Read-only view of an extracted draft, with compliance flags highlighted. */
export function DraftView({ draft, venueName }: { draft: DealDraft; venueName?: string | null }) {
  const flags = draft.compliance_flags ?? []
  const confidence = draft.confidence === null || draft.confidence === undefined ? null : Math.round(draft.confidence * 100)
  const price = formatPrice(draft.price_pence)
  const when = [daysLabel(draft.days_of_week ?? []), timeWindow(draft.start_time, draft.end_time)].filter(Boolean).join(', ')

  return (
    <div className={flags.length ? 'draft draft--flagged' : 'draft'}>
      <div className="draft__head">
        <h3 className="draft__title">{draft.title || 'Untitled deal'}</h3>
        {price && <span className="draft__price">{price}</span>}
      </div>
      <dl className="draft__fields">
        {venueName !== undefined && (
          <>
            <dt>Venue</dt>
            <dd>{venueName ?? <em>Not matched</em>}</dd>
          </>
        )}
        <dt>Type</dt>
        <dd>{CATEGORY_LABELS[draft.category] ?? draft.category}</dd>
        <dt>When</dt>
        <dd>{when || <em>Not found</em>}</dd>
        {draft.items && draft.items.length > 0 && (
          <>
            <dt>Includes</dt>
            <dd>{draft.items.join(', ')}</dd>
          </>
        )}
        {draft.description && (
          <>
            <dt>Details</dt>
            <dd>{draft.description}</dd>
          </>
        )}
        {confidence !== null && (
          <>
            <dt>Confidence</dt>
            <dd>
              <span className={confidence < 60 ? 'draft__confidence draft__confidence--low' : 'draft__confidence'}>
                {confidence}%
              </span>
            </dd>
          </>
        )}
      </dl>
      {flags.length > 0 && (
        <div className="draft__flags" role="note">
          <strong>
            {flags.length} {flags.length === 1 ? 'flag' : 'flags'} to check
          </strong>
          <ul>
            {flags.map((flag, i) => (
              <li key={i}>{flagText(flag)}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
