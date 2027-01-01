import { useRef, useState } from 'react'
import { clsx } from 'clsx'
import type { PortalAttemptResult, PortalSubmissionListItem, PortalVerdict } from '../types'
import { attemptDate, isReviewed } from '../presentationPhrases'
import { useStill } from '../hooks/useStill'
import { useLanguage, useT } from '../../i18n/LanguageContext'
import { PortalReviewDetail } from './PortalReviewDetail'

/** What a work that has not passed lacks; the number only as the server gave it. */
function WhatNext({ rule }: { rule: PortalVerdict['pass_rule'] }) {
  const t = useT()
  if (!rule) return t('portal.work.fix')
  if (rule.required_unmet) return t('portal.work.requiredUnmet')
  return t('portal.work.threshold', { threshold: rule.threshold })
}

/**
 * The outcome of a reviewed attempt, in one look: passed or not, and the score.
 * ``alreadyPassed`` — the assignment has, with some attempt: one that has not is
 * then no call to submit, and pay, again.
 */
export function ResultBand({
  score,
  verdict,
  alreadyPassed,
}: PortalAttemptResult & { alreadyPassed: boolean }) {
  const t = useT()
  const passed = score === null || (verdict?.passed ?? false)
  let title = t('portal.state.label.reviewed')
  let tone = ['bg-forest-pale', 'text-forest']
  if (score !== null && passed) title = t('portal.work.passed', { score })
  else if (score !== null) {
    title = t(alreadyPassed ? 'portal.work.attemptNotPassed' : 'portal.work.notPassed', { score })
    tone = alreadyPassed ? ['bg-amber-pale', 'text-amber-dark'] : ['bg-coral-pale', 'text-coral']
  }
  return (
    <div className={clsx('rounded-2xl p-5', tone[0])}>
      <p className={clsx('text-xl font-bold', tone[1])}>{title}</p>
      {!passed && (
        <p className="mt-1 text-ink">
          {alreadyPassed ? t('portal.work.passedAlready') : <WhatNext rule={verdict?.pass_rule} />}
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
export function AttemptResult({
  row,
  alreadyPassed,
}: {
  row: PortalSubmissionListItem
  alreadyPassed: boolean
}) {
  const language = useLanguage()
  const box = useRef<HTMLDivElement>(null)
  // Opened before it was reviewed: the review will come by itself.
  const [awaited] = useState(!isReviewed(row.presentation.state))
  useStill(box, awaited)
  return (
    <div ref={box} className="space-y-4">
      <p className="break-words text-sm text-ink-muted">
        {[row.original_filename, attemptDate(language, row.created_at)].filter(Boolean).join(' · ')}
      </p>
      {isReviewed(row.presentation.state) && (
        <ResultBand score={row.score} verdict={row.verdict} alreadyPassed={alreadyPassed} />
      )}
      <PortalReviewDetail row={row} withScore={false} />
    </div>
  )
}
