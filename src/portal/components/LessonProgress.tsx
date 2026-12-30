import { useT } from '../../i18n/LanguageContext'
import type { Lesson } from '../lessons'
import { progressOf } from '../progress'

/** How much of a lesson is done, in words and as a bar; nothing where it is not known. */
export function LessonProgress({ lesson, className }: { lesson: Lesson; className?: string }) {
  const t = useT()
  const progress = progressOf(lesson)
  if (progress === null) return null
  const { done, total, partial } = progress
  let words = t(partial ? 'portal.lesson.doneRequired' : 'portal.lesson.done', { done, total })
  if (done === total) words = t('portal.lesson.doneAll')
  return (
    <div className={className}>
      <p className="text-[0.9375rem] font-medium text-ink">{words}</p>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-canvas-dark" aria-hidden>
        <div className="h-full rounded-full bg-forest" style={{ width: `${(done / total) * 100}%` }} />
      </div>
    </div>
  )
}
