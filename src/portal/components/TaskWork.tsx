import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { clsx } from 'clsx'
import type { PortalMaterialItem, PortalSubmissionListItem } from '../types'
import { usePhone } from '../hooks/usePhone'
import { isReviewed, isUnderReview } from '../presentationPhrases'
import { isDone } from '../progress'
import { reveal } from '../reveal'
import { TASK_PARTS, type TaskPart, type TaskView } from '../stores/place'
import { AttemptResult, ResultBand } from './AttemptResult'
import { Loading } from './Loading'
import { PortalSubmissionsList } from './PortalSubmissionsList'
import { PortalSubmitForm } from './PortalSubmitForm'
import { ProjectBaseSection } from './ProjectBaseSection'
import { useT } from '../../i18n/LanguageContext'
import type { MessageKey } from '../../i18n/translate'

const PART_NAME: Record<TaskPart, MessageKey> = {
  task: 'portal.work.task',
  submit: 'portal.work.submitTab',
  remarks: 'portal.work.remarks',
}

function PartTabs({
  open,
  onOpen,
  labelledBy,
  id,
}: {
  open: TaskPart
  onOpen: (part: TaskPart) => void
  labelledBy: string
  id: string
}) {
  const t = useT()
  const onKeyDown = (e: KeyboardEvent) => {
    const at = TASK_PARTS.indexOf(open)
    const count = TASK_PARTS.length
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1 + count, Home: 0, End: count - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    const part = TASK_PARTS[to % count]!
    onOpen(part)
    document.getElementById(`${id}-${part}-tab`)?.focus()
  }
  return (
    <div
      role="tablist"
      aria-labelledby={labelledBy}
      onKeyDown={onKeyDown}
      className="mt-5 flex rounded-xl bg-canvas-dark p-1"
    >
      {TASK_PARTS.map((part) => (
        <button
          key={part}
          type="button"
          role="tab"
          id={`${id}-${part}-tab`}
          aria-controls={`${id}-${part}`}
          aria-selected={part === open}
          tabIndex={part === open ? 0 : -1}
          onClick={() => onOpen(part)}
          className={clsx(
            'min-w-0 flex-1 rounded-lg px-2 text-[0.9375rem] font-semibold',
            part === open ? 'bg-white text-ink' : 'text-ink-light',
          )}
        >
          {t(PART_NAME[part])}
        </button>
      ))}
    </div>
  )
}

/**
 * Brings the focus to a part the page has just opened. It was not the keyboard, and the
 * outline of the whole part would say nothing: there is none until the focus is back.
 */
function bringFocus(panel: HTMLElement): void {
  panel.dataset.brought = ''
  panel.addEventListener('blur', left)
  panel.focus({ preventScroll: true })
}

function left({ currentTarget }: FocusEvent): void {
  const panel = currentTarget as HTMLElement
  // The student is in another window or tab: in this one the focus stays where it was.
  if (document.activeElement === panel) return
  delete panel.dataset.brought
  panel.removeEventListener('blur', left)
}

const BETWEEN = 'btn mt-5 border border-canvas-dark bg-white text-ink hover:bg-canvas-dark/50'

/**
 * A task whose work is a file: its text, the place to submit and the result.
 *
 * The text or the result, one in place of the other, with a button over each that
 * leads to the other; the place to submit is beside them, always in sight, or on
 * a narrower page under them. On a phone — a tab for each of the three. What is
 * not shown is hidden and not taken away: a file chosen, a comment, a reply begun
 * stay as they are. (Another attempt's result does replace the one shown.)
 *
 * It opens on the result when the newest attempt is reviewed, which the tree of
 * the course knows before the list of attempts comes, and on the text otherwise.
 * After that only the student moves it — or the review they asked for with
 * "refresh", when it has come; one that came after the course was read, told by
 * the first list of attempts, unless they are already reading the text; or the
 * answer to a work on its way, accepted or not, back to the form, which says it.
 */
export function TaskWork({
  item,
  titleId,
  about,
  text,
  courseLanguage,
  view: kept,
  onView,
  onClosed,
  onListed,
  onSubmitted,
}: {
  item: PortalMaterialItem
  titleId: string
  /** What the step says of itself: its number, name, description. */
  about: ReactNode
  text: ReactNode
  courseLanguage: string | null
  /** What was open when the student was here last, if they have come back. */
  view?: TaskView
  onView?: (view: TaskView) => void
  /** Whether the task takes works may not be as the course on screen has it. */
  onClosed?: () => void
  /** The attempts have come; the function is to be the same one all along. */
  onListed: (attempts: PortalSubmissionListItem[]) => void
  onSubmitted: () => void
}) {
  const t = useT()
  const id = useId()
  const phone = usePhone()
  const newest = item.overlay?.presentation ?? null
  const [view, setView] = useState<TaskView>(
    () => kept ?? { part: newest && isReviewed(newest.state) ? 'remarks' : 'task', attempt: null },
  )
  const [attempts, setAttempts] = useState<PortalSubmissionListItem[] | null>(null)
  const [unread, setUnread] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const settledIds = useMemo(
    () => attempts?.filter((a) => !isUnderReview(a.presentation.state)).map((a) => a.id),
    [attempts],
  )

  useEffect(() => onView?.(view), [view, onView])

  /** Opens a part away from where the student has just pressed, and takes them there. */
  const goTo = useCallback(
    (part: TaskPart, attempt?: string) => {
      flushSync(() => setView((v) => ({ part, attempt: attempt ?? v.attempt })))
      const panel = document.getElementById(`${id}-${part}`)
      if (panel === null) return
      bringFocus(panel)
      const { top } = panel.getBoundingClientRect()
      if (top < 0 || top > window.innerHeight / 2) panel.scrollIntoView({ block: 'start' })
    },
    [id],
  )

  /** The form has something to say, and may be behind another tab. */
  const showForm = () => {
    const panel = document.getElementById(`${id}-submit`)
    if (!panel?.hidden) return
    flushSync(() => setView((v) => ({ ...v, part: 'submit' })))
    bringFocus(panel)
    // Its other words bring themselves into view.
    reveal(panel.querySelector<HTMLElement>('[data-short]'))
  }

  /** The attempts already seen reviewed; null until the list has come once. */
  const known = useRef<string[] | null>(null)
  // A first list that comes only after a work is sent has no news the student missed.
  const sent = useRef(false)
  const [start] = useState({ back: !!kept, reviewed: !!newest && isReviewed(newest.state) })
  const handleListed = useCallback(
    (listed: PortalSubmissionListItem[] | null, asked: boolean) => {
      setUnread(listed === null)
      if (listed === null) return
      const reviewed = listed.filter((a) => isReviewed(a.presentation.state)).map((a) => a.id)
      const first = known.current === null
      // The course may have been read before the review came: the student was on
      // another step. Then the first list is the news.
      const come = first
        ? !start.reviewed && reviewed.find((a) => a === listed[0]!.id)
        : reviewed.find((a) => !known.current!.includes(a))
      known.current = reviewed
      setAttempts(listed)
      onListed(listed)
      // From here on the result on screen is of this attempt, whatever is sent next.
      setView((v) => (v.attempt === null && listed[0] ? { ...v, attempt: listed[0].id } : v))
      if (!come || !(asked || (first && !sent.current))) return
      if (asked) goTo('remarks', come)
      // Not from under the eyes of a student who has begun to read.
      else if (!start.back && window.scrollY <= 0) {
        setView((v) => (v.part === 'task' ? { ...v, part: 'remarks' } : v))
      }
    },
    [goTo, onListed, start],
  )

  const handleSubmitted = () => {
    showForm()
    // A result on screen stays; one that is not gives way to the work just sent.
    setView((v) => (v.part === 'remarks' ? v : { ...v, attempt: null }))
    setReloadKey((n) => n + 1)
    sent.current = true
    onSubmitted()
  }

  const shown = attempts?.find((a) => a.id === view.attempt) ?? attempts?.[0]
  const attempted = newest !== null || shown !== undefined
  const alreadyPassed = isDone(item) || !!attempts?.some((a) => a.verdict?.passed)
  const isOpen: Record<TaskPart, boolean> = {
    task: phone ? view.part === 'task' : view.part !== 'remarks',
    submit: !phone || view.part === 'submit',
    remarks: view.part === 'remarks',
  }
  const panel = (part: TaskPart) => ({
    id: `${id}-${part}`,
    hidden: !isOpen[part],
    role: phone ? 'tabpanel' : undefined,
    'aria-label': t(PART_NAME[part]),
    tabIndex: phone ? 0 : -1,
  })

  let result: ReactNode
  if (shown !== undefined) {
    result = <AttemptResult key={shown.id} row={shown} alreadyPassed={alreadyPassed} />
  } else if (!attempted) {
    result = <p className="text-ink-muted">{t('portal.attempts.empty')}</p>
  } else {
    // The tree has the outcome of the newest attempt; the rest is in the list.
    const { last } = item.overlay ?? {}
    result = (
      <div className="space-y-4">
        {view.attempt === null && last && newest && isReviewed(newest.state) && (
          <ResultBand {...last} alreadyPassed={alreadyPassed} />
        )}
        {unread ? (
          <p data-absent className="rounded-xl bg-coral-pale p-3 text-sm text-coral">
            {t('portal.attempts.loadFailed')}
          </p>
        ) : (
          <Loading className="py-3 text-sm" />
        )}
      </div>
    )
  }

  // The outline is drawn inside, for outside it would lie over what is above; on a phone,
  // where Tab leads to it, beside the text and not over its first letters.
  const everyPanel = clsx(
    'max-lg:-mx-2 max-lg:scroll-mt-20 max-lg:px-2 lg:scroll-mt-6',
    'outline-offset-[-3px] data-[brought]:outline-none',
  )
  return (
    <article
      className="max-lg:flex max-lg:flex-col lg:max-xl:rounded-2xl lg:max-xl:border
                 lg:max-xl:border-canvas-dark lg:max-xl:bg-white lg:max-xl:p-7 xl:contents"
    >
      <div className="xl:col-start-1 xl:row-start-1 xl:rounded-2xl xl:border xl:border-canvas-dark xl:bg-white xl:p-7">
        {about}
        {phone && (
          <PartTabs
            open={view.part}
            onOpen={(part) => setView((v) => ({ ...v, part }))}
            labelledBy={titleId}
            id={id}
          />
        )}
        <section {...panel('remarks')} className={everyPanel}>
          {!phone && (
            <button type="button" onClick={() => goTo('task')} className={BETWEEN}>
              {t('portal.work.showTask')}
            </button>
          )}
          <div className="mt-5">{result}</div>
        </section>
        <section {...panel('task')} className={everyPanel}>
          {!phone && attempted && (
            <button type="button" onClick={() => goTo('remarks')} className={BETWEEN}>
              {t('portal.work.remarks')}
            </button>
          )}
          {text}
        </section>
      </div>
      <section
        {...panel('submit')}
        className={clsx(
          'mt-6 space-y-8 lg:max-xl:border-t lg:max-xl:border-canvas-dark lg:max-xl:pt-5',
          'xl:sticky xl:top-6 xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:mt-0 xl:max-h-[calc(100dvh-3rem)]',
          'xl:overflow-y-auto xl:rounded-2xl xl:border-2 xl:border-navy xl:bg-white xl:p-[1.125rem]',
          everyPanel,
        )}
      >
        {item.task_type === 'project' && item.base && (
          <ProjectBaseSection taskId={item.id} base={item.base} />
        )}
        <PortalSubmitForm
          taskId={item.id}
          taskType={item.task_type}
          courseLanguage={courseLanguage}
          base={item.base}
          settledIds={settledIds}
          attempted={attempted}
          closed={item.accepts_submissions === false}
          onClosed={onClosed}
          onSubmitted={handleSubmitted}
          onNotSent={showForm}
        />
        <PortalSubmissionsList
          taskId={item.id}
          reloadKey={reloadKey}
          onLoaded={handleListed}
          openId={isOpen.remarks ? shown?.id : null}
          onOpen={(attempt) => goTo('remarks', attempt)}
        />
      </section>
    </article>
  )
}
