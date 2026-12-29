import type { MessageKey } from '../i18n/translate'
import type { PortalMaterialItem, PortalSourceType } from './types'

// What a step of a lesson is for, said to the student beside its number. The
// one place that decides it: a purpose of the server's own, once it sends one,
// is read here and goes before the fields below.

export type Purpose = PortalSourceType | 'test' | 'homework' | 'project' | 'material'

const READ_OR_WATCHED: readonly PortalSourceType[] = [
  'video',
  'audio',
  'presentation',
  'text',
  'web',
  'code',
]

export function purposeOf(
  item: Pick<PortalMaterialItem, 'kind' | 'task_type' | 'source_type'>,
): Purpose {
  if (item.kind === 'task') {
    if (item.task_type === 'test' || item.task_type === 'project') return item.task_type
    return 'homework'
  }
  return READ_OR_WATCHED.find((source) => source === item.source_type) ?? 'material'
}

/** Whether the student answers this step with work of their own, sent as a file. */
export function takesWork(item: Pick<PortalMaterialItem, 'kind' | 'task_type' | 'source_type'>): boolean {
  const purpose = purposeOf(item)
  return purpose === 'homework' || purpose === 'project'
}

export const PURPOSE_KEY: Record<Purpose, MessageKey> = {
  video: 'portal.lesson.purpose.video',
  audio: 'portal.lesson.purpose.audio',
  presentation: 'portal.lesson.purpose.presentation',
  text: 'portal.lesson.purpose.text',
  web: 'portal.lesson.purpose.web',
  code: 'portal.lesson.purpose.code',
  test: 'portal.lesson.purpose.test',
  homework: 'portal.lesson.purpose.homework',
  project: 'portal.lesson.purpose.project',
  material: 'portal.lesson.purpose.material',
}
