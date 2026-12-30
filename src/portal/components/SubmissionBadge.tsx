import type { ReactNode } from 'react'
import { Check } from 'lucide-react'
import type { PortalSubmissionOverlay } from '../types'
import { isReviewed, presentationLabel, stateTone } from '../presentationPhrases'
import { passedResult } from '../progress'
import { useLanguage, useT } from '../../i18n/LanguageContext'

// Read-only submission overlay badge for a task node (Phase 6 / T4b; c2 +
// c3b "error"). Two tiers, and they answer different questions (step Г2 §2.3):
// the STATE comes from the latest attempt, the NUMBER from the one the task has
// passed with, with a tick, or else from the best one: the backend's own pick, the
// highest score of the REVIEWED attempts (pending and null-score ones never
// compete).
//
// Before this the state tier swallowed the number tier: a student whose latest
// attempt failed, or was still in flight, saw "Помилка" / "На перевірці" and
// their 77/100 vanished from the tree — the badge lost the standing result
// exactly when a new attempt put it at risk. The two are now shown together,
// in the tone of the state, because "what is happening now" and "what I have
// earned so far" are both true and neither replaces the other.
export function SubmissionBadge({
  overlay,
  passedWord,
}: {
  overlay: PortalSubmissionOverlay
  /** Another word for "passed"; empty — the score and the tick alone. */
  passedWord?: string
}) {
  const language = useLanguage()
  const t = useT()
  const base = 'text-xs px-2 py-0.5 rounded-full'
  const passed = passedResult(overlay)
  const { score = null } = passed ?? overlay.best ?? {}
  const words = passed ? (passedWord ?? t('portal.verdict.passed')) : t('portal.verdict.notPassed')
  let result: ReactNode = null
  if (passed || score !== null) {
    result = (
      <>
        {passed && <Check size={14} className="mr-1 inline align-[-0.15em]" aria-hidden />}
        {[score !== null && `${score}/100`, words].filter(Boolean).join(' · ')}
      </>
    )
  }

  const { presentation } = overlay
  // The server has something to say about the latest attempt whenever there is one.
  if (presentation === null) {
    return <span className={`${base} bg-canvas-dark text-ink-muted`}>{t('portal.badge.notSubmitted')}</span>
  }
  const { state } = presentation
  if (!isReviewed(state)) {
    // The latest attempt has not reached a graded result. WHICH of the four
    // ways it did not is the server's answer now (mentor-rebuild task 03); the
    // tree used to collapse them into "Помилка", so a student whose work simply
    // did not look like an attempt was told the system had broken.
    //
    // The number that rides along is an EARLIER attempt's, which is why it is
    // never shown alone here. DISTINCT from the reviewed branch below, where
    // "{score}/100 · не зараховано" means checked-and-not-passed.
    const label = presentationLabel(language, presentation)
    return (
      <span className={`${base} ${stateTone(state)}`}>
        {label}
        {result && <> · {result}</>}
      </span>
    )
  }

  // reviewed — the score + verdict, in its own tone.
  if (result) {
    const tone = passed ? 'bg-forest-pale text-forest' : 'bg-coral-pale text-coral'
    return <span className={`${base} ${tone}`}>{result}</span>
  }
  return (
    <span className={`${base} bg-forest-pale text-forest`}>
      {t('portal.state.label.reviewed')}
    </span>
  )
}
