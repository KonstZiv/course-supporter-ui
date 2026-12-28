import { useId } from 'react'
import { Link } from 'react-router-dom'
import { clsx } from 'clsx'
import { useT } from '../../i18n/LanguageContext'
import type { Lesson, Step } from '../lessons'
import { PURPOSE_KEY, purposeOf } from '../purpose'
import { SubmissionBadge } from './SubmissionBadge'

function StepLink({ step, current, to }: { step: Step; current: number; to: string }) {
  const t = useT()
  const { item, number } = step
  const isCurrent = number === current
  return (
    <Link
      to={to}
      aria-current={isCurrent ? 'step' : undefined}
      className={clsx(
        'flex gap-3 rounded-xl px-3 py-2 transition-colors',
        isCurrent ? 'bg-navy text-white' : 'text-ink hover:bg-canvas-dark/50',
      )}
    >
      <span
        className={clsx(
          'mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold text-navy',
          isCurrent ? 'bg-white' : 'border-2 border-navy',
        )}
      >
        {number}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <span className={clsx('text-[0.8125rem]', isCurrent ? 'text-white/80' : 'text-ink-muted')}>
            {t(PURPOSE_KEY[purposeOf(item)])}
          </span>
          {item.kind === 'task' && item.overlay && (
            <span className="mb-0.5">
              <SubmissionBadge overlay={item.overlay} />
            </span>
          )}
        </span>
        <span className="block break-words text-[0.9375rem] font-bold leading-snug">
          {item.label}
        </span>
        {number > current && item.description?.trim() && (
          <span className="mt-1 line-clamp-3 whitespace-pre-line break-words text-sm text-ink-light">
            {item.description}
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
 */
export function LessonStepList({
  lesson,
  current,
  addressOf,
}: {
  lesson: Lesson
  current: number
  addressOf: (materialId: string) => string
}) {
  const t = useT()
  const titleId = useId()
  return (
    <nav
      aria-labelledby={titleId}
      className="relative rounded-2xl border border-canvas-dark bg-white p-3"
    >
      {/* Beside the step the list needs no name; below it, on a narrow screen, it does. */}
      <h2 id={titleId} className="px-3 pb-2 pt-1 font-display text-xl text-ink lg:sr-only">
        {t('portal.lesson.stepsTitle')}
      </h2>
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
                <StepLink step={step} current={current} to={addressOf(step.item.id)} />
              </li>
            ))}
          </ol>
        </div>
      ))}
    </nav>
  )
}
