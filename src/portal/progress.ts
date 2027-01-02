import type { Lesson } from './lessons'
import { kindOf } from './purpose'
import { isReviewed, isUnderReview } from './presentationPhrases'
import { isNotCounted } from '../utils/materialPurpose'
import type {
  PortalAttemptResult,
  PortalMaterialItem,
  PortalSubmissionListItem,
  PortalSubmissionOverlay,
} from './types'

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

/**
 * What the list of attempts, the newest first, tells and the course read before it
 * does not have: an outcome of the newest attempt, or a score above the best. Each
 * is named by the attempt and its state: a review that broke, or was held for
 * units, may start over, and the attempt has another outcome then.
 */
export function newsOf(
  attempts: PortalSubmissionListItem[],
  overlay: PortalSubmissionOverlay | null,
): string[] {
  const { presentation, last, best } = overlay ?? {}
  return attempts
    .filter(({ presentation: { state }, score, verdict }, i) => {
      if (isUnderReview(state)) return false
      if (isReviewed(state) && (score ?? -1) > (best?.score ?? -1)) return true
      const known =
        state === presentation?.state &&
        score === (last?.score ?? null) &&
        verdict?.passed === last?.verdict?.passed
      return i === 0 && !known
    })
    .map(({ id, presentation: { state } }) => `${id} ${state}`)
}

const isCounted = (item: PortalMaterialItem) => !isNotCounted(item.purpose ?? '')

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

// One that was not taken for review leaves the student where they were.
const NOT_TAKEN: string[] = ['not_opened', 'not_an_attempt']

/** Whether the review of an attempt is over: there is a result, or a refusal to give one. */
export const isOver = (state: string): boolean => isReviewed(state) || NOT_TAKEN.includes(state)

const isSubmitted = ({ overlay }: PortalMaterialItem) =>
  !!overlay?.presentation && (!!overlay.best || !NOT_TAKEN.includes(overlay.presentation.state))

/** Whether another project of the lesson is submitted, so that this one is not owed. */
export function isSpared({ steps }: Lesson, item: PortalMaterialItem): boolean {
  return isChoice(item) && steps.some(({ item: other }) => isChoice(other) && isSubmitted(other))
}
