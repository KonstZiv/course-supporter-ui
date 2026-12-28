import type { PortalSubmissionOverlay } from '../types'
import { isReviewed, presentationLabel, stateTone } from '../presentationPhrases'
import { useLanguage, useT, type Translate } from '../../i18n/LanguageContext'

// The student's best usable result, as one phrase, or null when no attempt has
// earned one yet. ``best`` is the backend's own pick (highest-scored REVIEWED
// attempt with a non-null score — pending and null-score attempts never
// compete), so this only formats it.
function bestResult(t: Translate, overlay: PortalSubmissionOverlay): string | null {
  const best = overlay.best
  if (!best || best.score === null) return null
  const verdict = best.verdict?.passed ? t('portal.verdict.passed') : t('portal.verdict.notPassed')
  return `${best.score}/100 · ${verdict}`
}

// Read-only submission overlay badge for a task node (Phase 6 / T4b; c2 +
// c3b "error"). Two tiers, and they answer different questions (step Г2 §2.3):
// the STATE comes from the latest attempt, the NUMBER from the best one.
//
// Before this the state tier swallowed the number tier: a student whose latest
// attempt failed, or was still in flight, saw "Помилка" / "На перевірці" and
// their 77/100 vanished from the tree — the badge lost the standing result
// exactly when a new attempt put it at risk. The two are now shown together,
// in the tone of the state, because "what is happening now" and "what I have
// earned so far" are both true and neither replaces the other.
export function SubmissionBadge({ overlay }: { overlay: PortalSubmissionOverlay }) {
  const language = useLanguage()
  const t = useT()
  const base = 'text-xs px-2 py-0.5 rounded-full whitespace-nowrap'
  const result = bestResult(t, overlay)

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
        {result ? `${label} · ${result}` : label}
      </span>
    )
  }

  // reviewed — the best usable score + verdict, in its own tone.
  if (result) {
    const passed = overlay.best?.verdict?.passed ?? false
    const tone = passed ? 'bg-forest-pale text-forest' : 'bg-coral-pale text-coral'
    return <span className={`${base} ${tone}`}>{result}</span>
  }
  return (
    <span className={`${base} bg-forest-pale text-forest`}>
      {t('portal.state.label.reviewed')}
    </span>
  )
}
