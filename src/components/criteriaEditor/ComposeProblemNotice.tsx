import { AlertCircle, X } from 'lucide-react'
import { useLanguage, useT } from '../../i18n/LanguageContext'
import type { ComposeProblem } from '../../hooks/useComposeWindow'
import type { MessageKey } from '../../i18n/translate'
import type { LetterContext } from '../../utils/contactAdmin'
import { formatNumber } from '../../utils/units'
import { NewTabLink } from '../billing/NewTabLink'
import { ContactAdmin } from '../ui/ContactAdmin'

type Words = Record<
  Exclude<ComposeProblem['kind'], 'insufficientUnits'>,
  MessageKey
>

const WORDS: Words = {
  taskNotReady: 'panel.criteria.refusal.taskNotReady',
  noAccess: 'panel.criteria.refusal.noAccess',
  tooManyRequests: 'panel.criteria.refusal.tooManyRequests',
  failed: 'panel.billing.actionFailed',
}

/**
 * Why a paid action was not done (nothing composed or kept, unless `words` says
 * otherwise for another action), and the next step.
 */
export function ComposeProblemNotice({
  problem,
  context,
  words,
  onClose,
  onRefresh,
}: {
  problem: ComposeProblem
  context: LetterContext
  words?: Partial<Words>
  onClose: () => void
  onRefresh: () => void
}) {
  const language = useLanguage()
  const t = useT()

  return (
    <div className="rounded-xl p-3 border border-coral bg-coral-pale/40 text-ink flex items-start gap-2">
      <AlertCircle size={18} className="text-coral shrink-0 mt-0.5" />
      <div className="space-y-2 min-w-0 flex-1">
        <p role="alert" className="text-sm break-words">
          {problem.kind !== 'insufficientUnits'
            ? t(words?.[problem.kind] ?? WORDS[problem.kind])
            : problem.short
              ? t('panel.criteria.compose.short', {
                  n: formatNumber(language, problem.short.price),
                  available: formatNumber(language, problem.short.available),
                })
              : t('panel.criteria.compose.shortUncounted')}
        </p>
        {problem.kind === 'insufficientUnits' && (
          <p className="text-sm">
            <NewTabLink href="/billing">
              {t('panel.billing.buyUnits')}
            </NewTabLink>
          </p>
        )}
        {problem.kind === 'taskNotReady' && (
          <button type="button" onClick={onRefresh} className="btn-secondary btn-sm">
            {t('panel.criteria.refresh')}
          </button>
        )}
        {problem.kind === 'failed' && problem.is5xx && (
          <ContactAdmin fallback="after-click" context={context} />
        )}
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label={t('panel.criteria.closeMessage')}
        title={t('panel.criteria.closeMessage')}
        className="text-ink-muted hover:text-ink p-1 rounded-lg transition-colors shrink-0"
      >
        <X size={16} />
      </button>
    </div>
  )
}
