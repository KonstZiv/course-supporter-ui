import { useId } from 'react'
import { Link } from 'react-router-dom'
import { clsx } from 'clsx'
import { X } from 'lucide-react'
import { useT } from '../../i18n/LanguageContext'
import type { Lesson, Step } from '../lessons'
import { isDone } from '../progress'
import { purposeAndLength } from '../purpose'
import { LessonProgress } from './LessonProgress'
import { StepMark } from './StepMark'

function StepLink({
  lesson,
  step,
  current,
  to,
  onClose,
}: {
  lesson: Lesson
  step: Step
  current: number
  to: string
  onClose?: () => void
}) {
  const t = useT()
  const { item, number } = step
  const isCurrent = number === current
  const done = isDone(item)
  // Of a test the server has no description; what it takes to pass is one.
  const about =
    item.task_type === 'test' && item.pass_threshold != null
      ? t('portal.lesson.toPass', { score: item.pass_threshold })
      : item.description?.trim()
  return (
    <Link
      to={to}
      // Over the page the step chosen takes the place of the list in the
      // history; the one already open has only the list to close. Beside the step
      // it is left to the router, which adds no entry for the address it is at.
      replace={onClose ? true : undefined}
      onClick={(e) => {
        if (!isCurrent || onClose === undefined) return
        e.preventDefault()
        onClose()
      }}
      aria-current={isCurrent ? 'step' : undefined}
      className={clsx(
        'flex gap-3 rounded-xl px-3 py-2 transition-colors',
        isCurrent ? 'bg-navy text-white' : 'text-ink hover:bg-canvas-dark/50',
      )}
    >
      <span
        className={clsx(
          'mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold',
          done ? 'bg-forest text-white' : 'text-navy',
          isCurrent && (done ? 'ring-2 ring-white' : 'bg-white'),
          !isCurrent && !done && 'border-2 border-navy',
        )}
      >
        {number}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <span className={clsx('text-[0.8125rem]', isCurrent ? 'text-white/80' : 'text-ink-muted')}>
            {purposeAndLength(t, item)}
          </span>
          <span className={clsx('flex empty:hidden', item.kind === 'task' && 'mb-0.5')}>
            <StepMark item={item} lesson={lesson} onNavy={isCurrent} />
          </span>
        </span>
        <span className="block break-words text-[0.9375rem] font-bold leading-snug">
          {item.label}
        </span>
        {number > current && about && (
          <span className="mt-1 line-clamp-3 whitespace-pre-line break-words text-sm text-ink-light">
            {about}
          </span>
        )}
      </span>
    </Link>
  )
}

/**
 * All the steps of a lesson, numbered through; a nested section's stand under
 * its name. A description is for what is still ahead: the current step has its
 * own on the page, and the ones before it are done with. Here it is three lines
 * at most — a model writes up to 512 characters; the step itself has it whole.
 *
 * It stands beside the step or, given `onClose`, over the page (`LessonStepsOverlay`):
 * then with its name, a cross and how much of the lesson is done, which stay in
 * sight while the steps scroll.
 */
export function LessonStepList({
  lesson,
  current,
  addressOf,
  onClose,
}: {
  lesson: Lesson
  current: number
  addressOf: (materialId: string) => string
  onClose?: () => void
}) {
  const t = useT()
  const titleId = useId()
  return (
    <nav
      aria-labelledby={titleId}
      className={clsx(
        'relative bg-white',
        onClose ? 'px-2 pb-4' : 'rounded-2xl border border-canvas-dark p-3',
      )}
    >
      {onClose ? (
        <div className="sticky top-0 z-10 bg-white py-2 pl-3">
          <div className="flex items-center justify-between">
            <h2 id={titleId} className="font-display text-xl text-ink">
              {t('portal.lesson.stepsTitle')}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('portal.lesson.closeSteps')}
              className="flex h-11 w-11 items-center justify-center rounded-xl text-navy"
            >
              <X size={24} aria-hidden />
            </button>
          </div>
          <LessonProgress lesson={lesson} className="pb-1 pr-3" />
        </div>
      ) : (
        // Beside the step the list needs no name to the eye.
        <h2 id={titleId} className="sr-only">
          {t('portal.lesson.stepsTitle')}
        </h2>
      )}
      {lesson.groups.map((group) => (
        <div key={group.id}>
          {group.title !== null && (
            <h3 className="break-words px-3 pb-1 pt-4 font-display text-lg text-ink">
              {group.title}
            </h3>
          )}
          <ol>
            {group.steps.map((step) => (
              <li key={step.item.id}>
                <StepLink
                  lesson={lesson}
                  step={step}
                  current={current}
                  to={addressOf(step.item.id)}
                  onClose={onClose}
                />
              </li>
            ))}
          </ol>
        </div>
      ))}
    </nav>
  )
}
