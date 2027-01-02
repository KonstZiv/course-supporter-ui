import { Link } from 'react-router-dom'
import { RotateCcw } from 'lucide-react'
import { ContactAdmin } from '../ui/ContactAdmin'
import { useLanguage, useT } from '../../i18n/LanguageContext'
import type { LetterContext } from '../../utils/contactAdmin'
import { composeLabel, composePriceOf } from '../../utils/composePrice'
import { canKeep, criteriaState } from '../../utils/criteriaState'
import type { CriteriaView } from '../../types/api'

interface CriteriaStatusCardProps {
  criteria: CriteriaView
  /** A composing or a keeping is on its way. */
  busy: boolean
  backTo: string
  context: LetterContext
  onCompose: (kind: 'first' | 'again') => void
  onKeep: () => void
  onRefresh: () => void
}

/**
 * The state of a task's criteria and what the author may do about it: the whole
 * page when there is no list, a card above the list when a list in force has
 * something to say. Nothing when it has not.
 */
export function CriteriaStatusCard({
  criteria,
  busy,
  backTo,
  context,
  onCompose,
  onKeep,
  onRefresh,
}: CriteriaStatusCardProps) {
  const language = useLanguage()
  const t = useT()
  const { message, compose, refresh, back, admin } = criteriaState(criteria)
  const price = composePriceOf(
    criteria.charging_enabled,
    criteria.compose_price_units,
  )
  const keep = canKeep(criteria)
  const guideCut = criteria.author_guide_cut === true
  const waiting =
    criteria.status === 'ready' ? 0 : (criteria.waiting_submissions ?? 0)

  if (message === null && !guideCut && !keep) return null

  return (
    <div className="card p-6 space-y-4">
      {message !== null && (
        <p role="status" className="text-body text-ink leading-relaxed">
          {t(message)}
        </p>
      )}
      {guideCut && (
        <p className="text-sm text-ink-light leading-relaxed">
          {t('panel.criteria.state.guideCut')}
        </p>
      )}
      {waiting > 0 && (
        <p className="text-sm font-medium text-ink">
          {t('panel.criteria.waiting', { works: waiting })}
        </p>
      )}
      {compose && price.kind === 'unknown' && (
        <p className="text-sm text-ink">{t('panel.priceEstimate.failed')}</p>
      )}

      <div className="flex flex-wrap items-center gap-3 empty:hidden">
        {compose && price.kind !== 'unknown' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onCompose(compose)}
            className="btn-primary text-sm px-4 py-2"
          >
            {composeLabel(
              language,
              compose === 'again'
                ? t('panel.criteria.compose.again')
                : t('panel.criteria.compose.button'),
              price,
            )}
          </button>
        )}

        {keep && (
          <button
            type="button"
            disabled={busy}
            onClick={onKeep}
            className="btn-secondary text-sm px-4 py-2"
          >
            {t('panel.criteria.compose.keep')}
          </button>
        )}

        {(refresh || (compose && price.kind === 'unknown')) && (
          <button
            type="button"
            onClick={onRefresh}
            className="btn-secondary text-sm px-4 py-2"
          >
            <RotateCcw size={16} />
            <span>{t('panel.criteria.refresh')}</span>
          </button>
        )}

        {back && (
          <Link to={backTo} className="btn-secondary text-sm px-4 py-2">
            {t('panel.criteria.back')}
          </Link>
        )}

        {admin && <ContactAdmin fallback="after-click" context={context} />}
      </div>
    </div>
  )
}
