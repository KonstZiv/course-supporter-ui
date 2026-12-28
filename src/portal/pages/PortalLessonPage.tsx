import { useMemo, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useLanguage, useT } from '../../i18n/LanguageContext'
import { localeOf } from '../../i18n/languages'
import { CourseTreeStatus } from '../components/CourseTreeStatus'
import { LessonStep } from '../components/LessonStep'
import { LessonStepList } from '../components/LessonStepList'
import { PortalHeader } from '../components/PortalHeader'
import { rereadCourse, useCourseTree } from '../hooks/useCourseTree'
import {
  explainsSteps,
  findLesson,
  findStep,
  lessonAddress,
  lessonAfter,
  type Lesson,
  type OpenStep,
} from '../lessons'
import { courseAddress } from '../openCourses'
import { PURPOSE_KEY, purposeOf } from '../purpose'
import type { PortalMaterialTreeNode } from '../types'

/** The two ways on from a step; a way that leads nowhere is not shown. */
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
    const purpose = t(PURPOSE_KEY[purposeOf(following.item)])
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
    <div className="mt-6 flex flex-wrap gap-3">
      {previous !== undefined && (
        <Link
          to={addressOf(lesson.id, previous.item.id)}
          className="btn border border-canvas-dark bg-white text-ink hover:bg-canvas-dark/50"
        >
          {t('portal.lesson.back')}
        </Link>
      )}
      {next !== null && (
        <Link to={next.to} className="btn-primary ms-auto">
          {next.label}
        </Link>
      )}
    </div>
  )
}

/**
 * A lesson: the step the address names, and the numbered list of all of them.
 * On a computer the list stands to the left; on a narrow screen the step comes
 * first and the list below it, which is also their order for a screen reader —
 * opening a step moves the focus to its name.
 */
export function PortalLessonPage() {
  const { tenantId = '', rootId = '', nodeId = '', materialId } = useParams()
  const t = useT()
  const { tree, error } = useCourseTree(rootId)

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

  const lesson = open?.lesson ?? (tree && findLesson(tree, nodeId))
  const firstStep = lesson?.steps[0]
  const addressOf = (lessonId: string, id?: string) =>
    lessonAddress(tenantId, rootId, lessonId, id)

  return (
    <div className="flex-1">
      <PortalHeader current="courses" wide />

      <main className="mx-auto max-w-7xl px-6 pb-16 pt-7 lg:px-10">
        {tree && (
          <Link
            to={courseAddress(tenantId, rootId)}
            className="inline-flex items-start gap-1.5 font-medium text-navy hover:underline"
          >
            <ArrowLeft size={18} className="mt-1 shrink-0" aria-hidden />
            <span className="min-w-0 break-words">
              {t('portal.lesson.allLessons', { course: tree.title })}
            </span>
          </Link>
        )}
        {lesson && <h1 className="page-title mt-1 break-words">{lesson.title}</h1>}
        <CourseTreeStatus loading={tree === null} error={error} />

        {lesson && materialId === undefined && firstStep && (
          <Navigate to={addressOf(lesson.id, firstStep.item.id)} replace />
        )}
        {lesson && materialId === undefined && !firstStep && (
          <p className="mt-7 text-ink-muted">{t('portal.lesson.empty')}</p>
        )}
        {tree && !open && (lesson === null || materialId !== undefined) && (
          <p className="mt-7 text-ink-muted">{t('portal.material.unavailable')}</p>
        )}

        {open && (
          <div className="mt-7 grid gap-8 lg:grid-cols-[21.25rem_minmax(0,1fr)] lg:items-start">
            <div className="min-w-0 lg:col-start-2">
              {/* The key: a step opened starts anew — its form, its attempts, its video. */}
              <LessonStep
                key={open.step.item.id}
                item={open.step.item}
                number={open.step.number}
                total={open.lesson.steps.length}
                explainsSteps={explainsSteps(open.course, open.lesson, open.step)}
                courseLanguage={open.course.default_language}
                onSubmitted={() => rereadCourse(rootId)}
              />
              <StepNavigation
                course={open.course}
                lesson={open.lesson}
                number={open.step.number}
                addressOf={addressOf}
              />
            </div>
            <div className="min-w-0 lg:col-start-1 lg:row-start-1">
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
