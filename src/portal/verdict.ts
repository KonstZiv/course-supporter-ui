import type { MessageKey } from '../i18n/translate'
import type { PortalMaterialItem } from './types'

/** What of a task decides how its outcome is said. */
export type Judged = Pick<PortalMaterialItem, 'task_type' | 'pass_threshold'>

/**
 * The word for an outcome: a test is passed, a work is accepted. ``spoken``: a test
 * its author set no pass mark for has nothing to pass, so the score alone is seen,
 * and the word is for a screen reader, which is not told of the tick or the colour.
 */
export function verdictWord(
  task: Judged | undefined,
  passed: boolean,
): { word: MessageKey; spoken: boolean } {
  if (task?.task_type !== 'test') {
    return { word: passed ? 'portal.verdict.passed' : 'portal.verdict.notPassed', spoken: false }
  }
  if (!passed) return { word: 'portal.verdict.testNotPassed', spoken: false }
  const spoken = task.pass_threshold === null
  return { word: spoken ? 'portal.verdict.testDone' : 'portal.verdict.testPassed', spoken }
}
