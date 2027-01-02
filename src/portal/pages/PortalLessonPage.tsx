import { useMemo, useRef, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { clsx } from 'clsx'
import { useLanguage, useT } from '../../i18n/LanguageContext'
import { localeOf } from '../../i18n/languages'
import { CourseTreeStatus } from '../components/CourseTreeStatus'
import { LessonProgress } from '../components/LessonProgress'
import { LessonStep } from '../components/LessonStep'
import { LessonStepList } from '../components/LessonStepList'
import { LessonStepsOverlay } from '../components/LessonStepsOverlay'
import { PortalHeader } from '../components/PortalHeader'
import { rereadCourse, useCourseTree } from '../hooks/useCourseTree'
import { useFullScreen } from '../hooks/useFullScreen'
import { usePlace } from '../hooks/usePlace'
import {
  explainsSteps,
  findLesson,
  findMoved,
  findStep,
  lessonAddress,
  lessonAfter,
  type Lesson,
  type OpenStep,
} from '../lessons'
import { courseAddress } from '../openCourses'
import { purposeOf, takesWork } from '../purpose'
import type { PortalMaterialTreeNode } from '../types'

/**
 * The two ways on from a step; a way that leads nowhere is not shown. On a
 * phone they are a bar at the bottom of the screen. It is ``sticky``: at the end
 * of the step it lies under it, so it covers neither the step nor the footer.
 * While the student writes it is let down a whole screen, or a keyboard that
 * shortens the screen would leave above itself little but the bar. It comes back
 * half a second later: "Submit" pressed right after the writing takes the focus
 * away, and the bar must not come between the press and the release.
 */
function StepNavigation({
  course,
  lesson,
  number,
  addressOf,
}: {
  course: PortalMaterialTreeNode
  lesson: Lesson
  number: number
  addressOf: (lessonId: string, materialId?: string) => string
}) {
  const language = useLanguage()
  const t = useT()
  const previous = lesson.steps[number - 2]
  const following = lesson.steps[number]
  const nextLesson = following === undefined ? lessonAfter(course, lesson.id) : null

  let next: { to: string; label: string } | null = null
  if (following !== undefined) {
    const purpose = t(purposeOf(following.item))
    next = {
      to: addressOf(lesson.id, following.item.id),
      label: t('portal.lesson.next', {
        purpose: purpose.charAt(0).toLocaleLowerCase(localeOf(language)) + purpose.slice(1),
      }),
    }
  } else if (nextLesson !== null) {
    next = {
      to: addressOf(nextLesson.id, nextLesson.steps[0]?.item.id),
      label: t('portal.lesson.nextLesson'),
    }
  }

  return (
    <div
      className="mt-6 flex flex-wrap gap-3 max-lg:sticky max-lg:bottom-0 max-lg:z-10 max-lg:-mx-5
                 max-lg:[transition:bottom_0s_0.5s]
                 max-lg:mt-auto max-lg:flex-nowrap max-lg:border-t max-lg:border-canvas-dark
                 max-lg:bg-white max-lg:px-4 max-lg:pt-3
                 max-lg:pb-[max(0.75rem,env(safe-area-inset-bottom))] max-lg:empty:hidden
                 max-lg:group-has-[textarea:focus]/step:bottom-[-100vh]
                 max-lg:group-has-[textarea:focus]/step:delay-0"
    >
      {previous !== undefined && (
        <Link
          to={addressOf(lesson.id, previous.item.id)}
          className="btn border border-canvas-dark bg-white text-ink hover:bg-canvas-dark/50 max-lg:only:flex-1"
        >
          {t('portal.lesson.back')}
        </Link>
      )}
      {next !== null && (
        <Link to={next.to} className="btn-primary ms-auto text-center max-lg:flex-1">
          {next.label}
        </Link>
      )}
    </div>
  )
}

/**
 * A lesson: the step the address names, and the numbered list of all of them.
 * On a computer the list stands to the left; in the markup it comes after the
 * step, which is their order for a screen reader — opening a step moves the
 * focus to its name. On a phone (narrower than ``lg``, all the ``max-lg:`` here)
 * there is only the step, between the name of the lesson, in place of the
 * portal's header, and the ways on; the list opens over the page.
 */
export function PortalLessonPage() {
  const { tenantId = '', rootId = '', nodeId = '', materialId } = useParams()
  const t = useT()
  const { tree, error } = useCourseTree(rootId)
  const { visit, returned, slide, keepSlide, view, keepView } = usePlace()
  const full = useFullScreen()

  // The author may take a material away while its student is sending the work.
  // The tree read again no longer has it; the step stays, with the word that
  // the work is sent, until the student leaves its address.
  const found = useMemo(
    () => tree && findStep(tree, nodeId, materialId),
    [tree, nodeId, materialId],
  )
  const [seen, setSeen] = useState<OpenStep | null>(null)
  if (found !== null && found !== seen) setSeen(found)
  const stillOpen =
    tree !== null && seen?.lesson.id === nodeId && seen.step.item.id === materialId
  const open = found ?? (stillOpen ? seen : null)
  // Not from under a student who has it open: their form would begin anew.
  const moved = tree && !open && materialId ? findMoved(tree, materialId) : null

  // Once for each material: a mark the server could not keep is not there however
  // often the course is read.
  const marked = useRef(new Set<string>())
  const handleOpened = (id: string) => {
    if (marked.current.has(id)) return
    marked.current.add(id)
    rereadCourse(rootId, true)
  }
  // Once for each outcome as well; a course that did not come is asked for again
  // with the next list of attempts.
  const handleNews = (news: string[]) => {
    const untold = news.filter((outcome) => !marked.current.has(outcome))
    if (untold.length === 0) return
    untold.forEach((outcome) => marked.current.add(outcome))
    rereadCourse(rootId, true, () => untold.forEach((outcome) => marked.current.delete(outcome)))
  }

  const lesson = open?.lesson ?? (tree && findLesson(tree, nodeId))
  const firstStep = lesson?.steps[0]
  const addressOf = (lessonId: string, id?: string) =>
    lessonAddress(tenantId, rootId, lessonId, id)
  // A course that could not be read has no name to put in the phone's row.
  const unread = tree === null && error !== null

  return (
    <div className="flex-1 max-lg:flex max-lg:min-h-dvh max-lg:flex-col">
      <div className={clsx(!unread && 'max-lg:hidden')}>
        <PortalHeader current="courses" wide />
      </div>

      <main
        className="mx-auto max-w-7xl px-6 pb-16 pt-7 lg:px-10 max-lg:flex max-lg:w-full max-lg:flex-1
                   max-lg:flex-col max-lg:px-5 max-lg:pb-0 max-lg:pt-0
                   max-lg:[&_:is(button,select,a[class*=btn])]:min-h-11"
      >
        {!unread && (
          <div
            className="max-lg:-mx-5 max-lg:flex max-lg:min-h-14 max-lg:items-start max-lg:gap-1
                       max-lg:border-b max-lg:border-canvas-dark max-lg:bg-white max-lg:px-2"
          >
            {tree && (
              <Link
                to={courseAddress(tenantId, rootId)}
                className="inline-flex items-start gap-1.5 font-medium text-navy hover:underline
                           max-lg:relative max-lg:mt-1.5 max-lg:min-h-11 max-lg:min-w-11 max-lg:items-center
                           max-lg:justify-center"
              >
                <ArrowLeft size={18} className="mt-1 shrink-0 max-lg:mt-0 max-lg:h-6 max-lg:w-6" aria-hidden />
                {/* On a phone the lesson's own name stands beside the arrow. */}
                <span className={clsx('min-w-0 break-words', lesson && 'max-lg:sr-only')}>
                  {t('portal.lesson.allLessons', { course: tree.title })}
                </span>
              </Link>
            )}
            {lesson && (
              <div className="mt-1 flex items-end justify-between gap-8 max-lg:contents">
                <h1 className="page-title min-w-0 break-words max-lg:py-3 max-lg:text-xl">
                  {lesson.title}
                </h1>
                {/* On a phone it is over the list of the steps. */}
                <LessonProgress lesson={lesson} className="w-72 shrink-0 pb-1.5 max-lg:hidden" />
              </div>
            )}
          </div>
        )}
        <CourseTreeStatus loading={tree === null} error={error} />

        {lesson && materialId === undefined && firstStep && (
          <Navigate to={addressOf(lesson.id, firstStep.item.id)} replace />
        )}
        {lesson && materialId === undefined && !firstStep && (
          <p className="mt-7 text-ink-muted">{t('portal.lesson.empty')}</p>
        )}
        {moved && (
          <Navigate to={addressOf(moved.lesson.id, moved.step.item.id)} replace />
        )}
        {tree && !open && !moved && (lesson === null || materialId !== undefined) && (
          <p className="mt-7 text-ink-muted">{t('portal.material.unavailable')}</p>
        )}

        {open && (
          <div
            className="mt-7 grid gap-8 lg:grid-cols-[21.25rem_minmax(0,1fr)] lg:items-start
                       max-lg:mt-5 max-lg:flex max-lg:flex-1 max-lg:flex-col"
          >
            <div
              className={clsx(
                'group/step min-w-0 lg:col-start-2 max-lg:flex max-lg:flex-1 max-lg:flex-col max-lg:gap-6',
                // The place to submit is a column of its own; the ways on stay
                // under the text, however tall that column is.
                takesWork(open.step.item) &&
                  'xl:grid xl:grid-cols-[minmax(0,1fr)_18rem] xl:grid-rows-[auto_1fr] xl:items-start xl:gap-x-8',
              )}
            >
              {/* The key: a step opened starts anew — its form, its attempts, its video. */}
              <LessonStep
                key={visit}
                item={open.step.item}
                number={open.step.number}
                total={open.lesson.steps.length}
                lesson={open.lesson.title}
                full={full}
                explainsSteps={explainsSteps(open.course, open.lesson, open.step)}
                stepsOverlay={
                  open.lesson.steps.length > 1 && (
                    <LessonStepsOverlay
                      lesson={open.lesson}
                      current={open.step.number}
                      addressOf={(id) => addressOf(open.lesson.id, id)}
                    />
                  )
                }
                courseLanguage={open.course.default_language}
                returned={returned}
                slide={slide}
                onSlide={keepSlide}
                view={view}
                onView={keepView}
                onOpened={() => handleOpened(open.step.item.id)}
                onNews={handleNews}
                onClosed={() => rereadCourse(rootId, true)}
                onSubmitted={() => rereadCourse(rootId)}
              />
              <StepNavigation
                course={open.course}
                lesson={open.lesson}
                number={open.step.number}
                addressOf={addressOf}
              />
            </div>
            <div className="min-w-0 max-lg:hidden lg:col-start-1 lg:row-start-1">
              <LessonStepList
                lesson={open.lesson}
                current={open.step.number}
                addressOf={(id) => addressOf(open.lesson.id, id)}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
