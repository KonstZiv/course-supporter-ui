import { Check } from 'lucide-react'
import { clsx } from 'clsx'
import { useT } from '../../i18n/LanguageContext'
import type { Lesson } from '../lessons'
import { isDone, isSpared } from '../progress'
import type { PortalMaterialItem } from '../types'
import { SubmissionBadge } from './SubmissionBadge'

/**
 * Where the student stands with a step: a material they have opened, the result
 * of a task. Nothing is said of a material not opened yet, nor of a project
 * another one was done in place of.
 */
export function StepMark({
  item,
  lesson,
  onNavy = false,
}: {
  item: PortalMaterialItem
  lesson: Lesson
  onNavy?: boolean
}) {
  const t = useT()
  if (item.kind === 'task') {
    if (item.overlay === null) return null
    if (item.overlay.presentation === null && isSpared(lesson, item)) return null
    // A test its author set no pass mark for has nothing to pass: the score alone.
    const testWord = item.pass_threshold === null ? '' : t('portal.lesson.testPassed')
    return (
      <SubmissionBadge
        overlay={item.overlay}
        passedWord={item.task_type === 'test' ? testWord : undefined}
      />
    )
  }
  if (!isDone(item)) return null
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 whitespace-nowrap text-[0.8125rem] font-medium',
        onNavy ? 'text-white' : 'text-forest',
      )}
    >
      <Check size={16} aria-hidden />
      {t('portal.lesson.opened')}
    </span>
  )
}
