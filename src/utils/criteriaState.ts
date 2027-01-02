import type { MessageKey } from '../i18n/translate'
import type { CriteriaView, NodeCriteriaTask } from '../types/api'

// What the server's answer about a task's criteria means on the screen. Pure:
// the statuses and the reasons are the server's, only the words and the next
// step are chosen here.

export interface CriteriaState {
  /** What happened; null when a list in force has nothing to say. */
  message: MessageKey | null
  /** The composing the author may start: the first one or a new one. */
  compose?: 'first' | 'again'
  /** Reading the state again by hand. */
  refresh?: boolean
  /** The way back to the course. */
  back?: boolean
  /** Writing to us is the next step. */
  admin?: boolean
}

export function isComposing(view: CriteriaView): boolean {
  return view.status === 'composing' || view.composing_again === true
}

/** The list of the previous text can be kept, when nothing is being composed. */
export function canKeep(view: CriteriaView): boolean {
  return view.previous_criteria === true && !isComposing(view)
}

/** A composing that brought no new list, by the reason of it. */
function afterFailure(reason: string, compose: 'first' | 'again'): CriteriaState {
  switch (reason) {
    case 'models_unavailable':
      return { message: 'panel.criteria.state.unavailable', compose }
    case 'limit_reached':
    case 'composition_error':
      return { message: 'panel.criteria.state.failed', admin: true }
    default:
      // Over a list in force «there is no list now» would be untrue.
      return {
        message:
          compose === 'again'
            ? 'panel.criteria.state.failed'
            : 'panel.criteria.status.unknown',
        admin: true,
      }
  }
}

/** No list, and none was tried for this text of the task. */
function notComposedYet(view: CriteriaView): CriteriaState {
  const closed = view.submissions_closed === true
  if (view.previous_criteria) {
    return {
      message: closed
        ? 'panel.criteria.state.changedTextClosed'
        : 'panel.criteria.state.changedText',
      compose: 'again',
    }
  }
  return {
    message: closed
      ? 'panel.criteria.state.noneClosed'
      : 'panel.criteria.state.none',
    compose: 'first',
  }
}

export function criteriaState(view: CriteriaView): CriteriaState {
  switch (view.status) {
    case 'ready':
      if (view.composing_again) {
        return { message: 'panel.criteria.state.composing' }
      }
      if (view.again_reason_code) {
        return afterFailure(view.again_reason_code, 'again')
      }
      return view.input_changed
        ? { message: 'panel.criteria.state.inputChanged', compose: 'again' }
        : { message: null }
    case 'composing':
      return { message: 'panel.criteria.state.composing', refresh: true }
    case 'awaiting_first_submission':
      return notComposedYet(view)
    case 'not_composed':
      if (view.reason_code === 'not_attempted') return notComposedYet(view)
      if (view.reason_code === 'task_not_processed') {
        return { message: 'panel.criteria.state.notProcessed', back: true }
      }
      return afterFailure(view.reason_code ?? '', 'first')
    default:
      return { message: 'panel.criteria.status.unknown', admin: true }
  }
}

/** The mark of a task's row in its section, or null for nothing to mark. */
export type CriteriaMark = 'composing' | 'none' | 'outdated'

export function criteriaMark(task: NodeCriteriaTask): CriteriaMark | null {
  if (task.status === 'composing' || task.composing_again) return 'composing'
  if (task.status !== 'ready') {
    return task.reason_code === 'task_not_processed' ? null : 'none'
  }
  // The author's own list is not outdated by the guide, as the section's
  // count of changed tasks has it.
  return task.input_changed && !task.author_edit ? 'outdated' : null
}

const FAILED_REASONS = new Set([
  'models_unavailable',
  'limit_reached',
  'composition_error',
])

/** The last composing of this task failed. */
export function composingFailed(task: NodeCriteriaTask): boolean {
  return (
    FAILED_REASONS.has(task.reason_code ?? '') ||
    FAILED_REASONS.has(task.again_reason_code ?? '')
  )
}
