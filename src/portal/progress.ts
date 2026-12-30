import type { Lesson } from './lessons'
import { kindOf } from './purpose'
import type { PortalAttemptResult, PortalMaterialItem, PortalSubmissionOverlay } from './types'

// What of a lesson is done. The one place that decides it: the counter, the
// circles and the marks of the steps all ask here.

/**
 * The attempt a task has passed with. ``best`` alone does not tell: it is the
 * highest score, and a required criterion not met may have held it back, while a
 * lower one has passed since.
 */
export function passedResult(overlay: PortalSubmissionOverlay | null): PortalAttemptResult | null {
  return [overlay?.best, overlay?.last].find((result) => result?.verdict?.passed) ?? null
}

/** A material is done once opened, a task once passed. */
export function isDone(item: PortalMaterialItem): boolean {
  return item.kind === 'task' ? passedResult(item.overlay) !== null : item.opened === true
}

const NOT_COUNTED = ['extra_homework', 'task_data']

const isCounted = (item: PortalMaterialItem) => !NOT_COUNTED.includes(item.purpose ?? '')

// Of several projects in a lesson the student does one.
const isChoice = (item: PortalMaterialItem) => kindOf(item) === 'project' && isCounted(item)

export interface Progress {
  done: number
  total: number
  /** Some steps of the lesson are left out of ``total``. */
  partial: boolean
}

/**
 * How many of the steps the student has to do are done. Null: there are none, or
 * the server does not say what was opened, and the number would be untrue.
 */
export function progressOf({ steps }: Lesson): Progress | null {
  const items = steps.map(({ item }) => item)
  if (items.some((item) => item.opened === undefined)) return null
  const projects = items.filter(isChoice)
  const others = items.filter((item) => isCounted(item) && !isChoice(item))
  const total = others.length + Math.min(projects.length, 1)
  if (total === 0) return null
  const done = others.filter(isDone).length + Number(projects.some(isDone))
  return { done, total, partial: total < items.length }
}

/** Whether another project of the lesson is submitted, so that this one is not owed. */
export function isSpared({ steps }: Lesson, item: PortalMaterialItem): boolean {
  return (
    isChoice(item) &&
    steps.some(({ item: other }) => isChoice(other) && !!other.overlay?.presentation)
  )
}
