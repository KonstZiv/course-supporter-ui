import { clsx } from 'clsx'
import type { PortalAttemptResult, PortalSubmissionListItem, PortalVerdict } from '../types'
import { attemptDate, isReviewed } from '../presentationPhrases'
import { useLanguage, useT } from '../../i18n/LanguageContext'
import { PortalReviewDetail } from './PortalReviewDetail'

/** What a work that has not passed lacks; the number only as the server gave it. */
function WhatNext({ rule }: { rule: PortalVerdict['pass_rule'] }) {
  const t = useT()
  if (!rule) return t('portal.work.fix')
  if (rule.required_unmet) return t('portal.work.requiredUnmet')
  return t('portal.work.threshold', { threshold: rule.threshold })
}

/** The outcome of a reviewed attempt, in one look: passed or not, and the score. */
export function ResultBand({ score, verdict }: PortalAttemptResult) {
  const t = useT()
  const passed = score === null || (verdict?.passed ?? false)
  let title = t('portal.state.label.reviewed')
  if (score !== null) title = t(passed ? 'portal.work.passed' : 'portal.work.notPassed', { score })
  return (
    <div className={clsx('rounded-2xl p-5', passed ? 'bg-forest-pale' : 'bg-coral-pale')}>
      <p className={clsx('text-xl font-bold', passed ? 'text-forest' : 'text-coral')}>{title}</p>
      {!passed && (
        <p className="mt-1 text-ink">
          <WhatNext rule={verdict?.pass_rule} />
        </p>
      )}
    </div>
  )
}

/**
 * One attempt in full: its outcome and the whole review, or, where there is no
 * review, why. The file and the date say which attempt it is: on a phone the list
 * of them is on another tab.
 */
export function AttemptResult({ row }: { row: PortalSubmissionListItem }) {
  const language = useLanguage()
  return (
    <div className="space-y-4">
      <p className="break-words text-sm text-ink-muted">
        {[row.original_filename, attemptDate(language, row.created_at)].filter(Boolean).join(' · ')}
      </p>
      {isReviewed(row.presentation.state) && <ResultBand score={row.score} verdict={row.verdict} />}
      <PortalReviewDetail row={row} withScore={false} />
    </div>
  )
}
