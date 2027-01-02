import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ChevronRight, RotateCw } from 'lucide-react'
import { clsx } from 'clsx'
import { portalApi, PortalApiError } from '../api/portalClient'
import type {
  PortalPresentation,
  PortalSubmissionListItem,
  PortalVerdict,
} from '../types'
import { useOnRecovery } from '../hooks/useOnRecovery'
import { failureOf, useReviewWait, type Failure } from '../hooks/useReviewWait'
import {
  attemptDate,
  isReviewed,
  isUnderReview,
  presentationLabel,
  stateTone,
} from '../presentationPhrases'
import { isOver } from '../progress'
import { notOpenedCountLabel } from '../rejectionReasons'
import type { Judged } from '../verdict'
import { Loading } from './Loading'
import { PortalReviewDetail } from './PortalReviewDetail'
import { Score } from './Score'
import { SessionOver } from './SessionOver'
import { useLanguage, useT } from '../../i18n/LanguageContext'

// Compact per-attempt chip. Reads the server's own answer about THIS attempt
// (mentor-rebuild task 03) — the portal no longer groups lifecycle statuses of
// its own, so the chip here and the badge in the tree cannot disagree.
function AttemptChip({
  task,
  presentation,
  score,
  verdict,
}: {
  task?: Judged
  presentation: PortalPresentation
  score: number | null
  verdict: PortalVerdict | null
}) {
  const language = useLanguage()
  const t = useT()
  const base = 'text-xs px-2 py-0.5 rounded-full whitespace-nowrap'
  const { state } = presentation
  if (!isReviewed(state)) {
    return (
      <span className={`${base} ${stateTone(state)}`}>
        {presentationLabel(language, presentation)}
      </span>
    )
  }
  if (score !== null) {
    const passed = verdict?.passed ?? false
    const tone = passed ? 'bg-forest-pale text-forest' : 'bg-coral-pale text-coral'
    return (
      <span className={`${base} ${tone}`}>
        <Score task={task} score={score} passed={passed} />
      </span>
    )
  }
  return <span className={`${base} bg-forest-pale text-forest`}>
      {t('portal.state.label.reviewed')}
    </span>
}

// "My attempts" for one task (Phase 6 / T4b, c3b; Q1 — a section of the task's
// step, below the submit form). Lists the student's own attempts (newest-first
// from the backend). A row expands inline to the review detail or, given
// ``onOpen``, opens its result elsewhere on the page (``TaskWork``), and the one
// open there (``openId``) is marked. Async states are explicit; 401 is
// centralised in portalClient. ``reloadKey`` bumps on a successful submit (Q7)
// so a new attempt appears.
//
// While an attempt is under review the list reads itself again (``useReviewWait``),
// without a spinner, and a reading that failed is not said: the next one tries
// again. After a refusal that asking cannot change it asks no more, until the student
// refreshes it; of these only the end of the session is said. An outcome that has come
// is said over the list and spoken, and moves neither the page nor the focus. The button
// to refresh stays, for the impatient.
export function PortalSubmissionsList({
  taskId,
  task,
  reloadKey,
  onLoaded,
  openId = null,
  onOpen,
}: {
  taskId: string
  // For the word of an outcome: a test has its own.
  task?: Judged
  reloadKey: number
  // Step Д: the attempts this list currently shows, reported upward so the
  // submit form can retire its "sent" notice once the attempt is not under review,
  // and the page can show a result; null — they could not be read, which a quiet
  // reading never says. ``asked``: it was the student who refreshed the list.
  onLoaded?: (attempts: PortalSubmissionListItem[] | null, asked: boolean) => void
  openId?: string | null
  onOpen?: (id: string) => void
}) {
  // The last list that has come; out of sight unless ``ready``.
  const [items, setItems] = useState<PortalSubmissionListItem[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  // How many outcomes have come since the student last did something about them.
  const [news, setNews] = useState(0)
  // After an outcome the list is read once more: the course that was to show it too
  // may not have come, and is asked for with the list (``onLoaded``).
  const [onceMore, setOnceMore] = useState(false)
  // What the latest reading left, as if each were quiet: whether to ask again.
  const [failure, setFailure] = useState<Failure | null>(null)
  const language = useLanguage()
  const t = useT()
  const [refreshNonce, setRefreshNonce] = useState(0)
  const [unfoldedId, setUnfoldedId] = useState<string | null>(null)
  const asked = useRef(false)
  // The number of the latest request: an answer to any other is out of date.
  const latest = useRef(0)
  /** The attempts whose review was over in the last list; null — none has come. */
  const over = useRef<string[] | null>(null)

  const read = useCallback(
    async (quiet: boolean) => {
      const request = ++latest.current
      try {
        const rows = await portalApi.submissions(taskId, quiet)
        if (request !== latest.current) return
        const before = over.current
        over.current = rows.filter((r) => isOver(r.presentation.state)).map((r) => r.id)
        const come = over.current.some((id) => before?.includes(id) === false)
        if (come) setNews((n) => n + 1)
        setOnceMore(come)
        setItems(rows)
        setState('ready')
        setFailure(null)
        onLoaded?.(rows, asked.current)
      } catch (err) {
        if (request !== latest.current) return
        if (!quiet && err instanceof PortalApiError && err.status === 401) return // centralised
        setFailure(failureOf(err, true))
        if (quiet) return
        setState('failed')
        onLoaded?.(null, false)
      }
      asked.current = false
    },
    // ``onLoaded`` is in the deps because the rule is right to ask. The parent
    // passes a function whose identity React keeps stable, so this does not
    // re-fetch on every render.
    [taskId, onLoaded],
  )

  useEffect(() => {
    const requests = latest
    setState('loading')
    setNews(0)
    setFailure(null)
    void read(false)
    return () => void requests.current++
  }, [read, reloadKey, refreshNonce])

  // A work just sent is under review even if the list that would say so has not come.
  const waiting =
    state === 'ready' || (state === 'failed' && reloadKey === 0)
      ? onceMore || items.some((it) => isUnderReview(it.presentation.state))
      : state === 'failed'
  const ended = failure === 'ended'
  useReviewWait(waiting && !ended && failure !== 'final', () => read(true))
  useOnRecovery(() => void read(state === 'ready'))

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-lg text-ink">{t('portal.attempts.title')}</h3>
        <button
          onClick={() => {
            asked.current = true
            setRefreshNonce((n) => n + 1)
          }}
          aria-label={t('portal.attempts.refreshLabel')}
          className="btn-ghost btn-sm"
        >
          <RotateCw size={14} />
          {t('portal.attempts.refresh')}
        </button>
      </div>

      {news > 0 && (
        <p className="rounded-xl bg-navy-pale p-3 text-sm text-ink">{t('portal.attempts.ready')}</p>
      )}
      {/* Outside the page: on a phone the list may be on a tab out of sight, and what
          is hidden is not spoken. Each outcome is a new element, to be spoken again. */}
      {createPortal(
        <div role="status" className="sr-only">
          {news > 0 && <p key={news}>{t('portal.attempts.ready')}</p>}
          {ended && <p>{t('portal.door.status.sessionEnded')}</p>}
        </div>,
        document.body,
      )}
      {ended && <SessionOver />}
      {state === 'loading' && <Loading className="py-3 text-sm" />}
      {state === 'failed' && (
        <div className="p-3 rounded-xl bg-coral-pale text-coral text-sm">
          {t('portal.attempts.loadFailed')}
        </div>
      )}
      {state === 'ready' && items.length === 0 && (
        <div className="text-sm text-ink-muted">{t('portal.attempts.empty')}</div>
      )}
      {state === 'ready' && items.length > 0 && (
        <ul className="space-y-2">
          {items.map((it) => {
            const open = unfoldedId === it.id
            const openThere = onOpen !== undefined && openId === it.id
            return (
              <li
                key={it.id}
                className={clsx(
                  'rounded-xl border',
                  openThere ? 'border-navy bg-navy-pale' : 'border-canvas-dark/40',
                )}
              >
                <button
                  onClick={() => {
                    setNews(0)
                    if (onOpen) onOpen(it.id)
                    else setUnfoldedId(open ? null : it.id)
                  }}
                  aria-expanded={onOpen ? undefined : open}
                  aria-current={openThere || undefined}
                  className="w-full flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-left"
                >
                  {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  <AttemptChip
                    task={task}
                    presentation={it.presentation}
                    score={it.score}
                    verdict={it.verdict}
                  />
                  {it.not_opened.length > 0 && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-amber-pale text-amber-dark whitespace-nowrap">
                      {notOpenedCountLabel(language, it.not_opened.length)}
                    </span>
                  )}
                  <span className="text-xs text-ink-muted ml-auto whitespace-nowrap">
                    {attemptDate(language, it.created_at)}
                  </span>
                </button>
                {it.original_filename && (
                  <div className="px-3 pb-1 text-xs text-ink-muted truncate">
                    {it.original_filename}
                  </div>
                )}
                {open && (
                  <div className="px-3 pb-3 pt-1 border-t border-canvas-dark/30">
                    <PortalReviewDetail row={it} task={task} />
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
