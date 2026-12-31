import type { Translate } from '../i18n/LanguageContext'
import type { MessageKey } from '../i18n/translate'
import type { PortalMaterialItem, PortalSourceType } from './types'

// What a step of a lesson is, and what it is for. The first is read off the
// material and decides how the step works: its form, its tabs, the hint for a
// newcomer. The second is said to the student, in its author's word where there
// is one, and decides nothing: notes may be a presentation.

export type Kind = PortalSourceType | 'test' | 'homework' | 'project' | 'material'

type Fields = Pick<PortalMaterialItem, 'kind' | 'task_type' | 'source_type'>

const READ_OR_WATCHED: readonly PortalSourceType[] = [
  'video',
  'audio',
  'presentation',
  'text',
  'web',
  'code',
]

export function kindOf(item: Fields): Kind {
  if (item.kind === 'task') {
    if (item.task_type === 'test' || item.task_type === 'project') return item.task_type
    return 'homework'
  }
  return READ_OR_WATCHED.find((source) => source === item.source_type) ?? 'material'
}

/** Whether the student answers this step with work of their own, sent as a file. */
export function takesWork(item: Fields): boolean {
  const kind = kindOf(item)
  return kind === 'homework' || kind === 'project'
}

const BY_KIND: Record<Kind, MessageKey> = {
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

/** By the server's codes (``MaterialPurpose``); one it adds later is not here. */
const BY_AUTHOR = new Map<string, MessageKey>([
  ['lecture_video', 'portal.lesson.purpose.lectureVideo'],
  ['short_test', 'portal.lesson.purpose.shortTest'],
  ['slides', 'portal.lesson.purpose.slides'],
  ['notes', 'portal.lesson.purpose.notes'],
  ['lesson_test', 'portal.lesson.purpose.lessonTest'],
  ['homework', 'portal.lesson.purpose.requiredHomework'],
  ['extra_homework', 'portal.lesson.purpose.extraHomework'],
  ['task_data', 'portal.lesson.purpose.taskData'],
])

/** The words for what a step is for: its author's, else by its kind. */
export function purposeOf(item: Fields & Pick<PortalMaterialItem, 'purpose'>): MessageKey {
  const kind = kindOf(item)
  // To the author the code says "required"; the student is not to take it for homework.
  if (kind === 'project' && item.purpose === 'homework') return BY_KIND.project
  return BY_AUTHOR.get(item.purpose ?? '') ?? BY_KIND[kind]
}

/** The same with how long the step is, where the server knows it. */
export function purposeAndLength(t: Translate, item: PortalMaterialItem): string {
  const { duration_sec: seconds, question_count: questions, slide_count: slides } = item
  let length: string | null = null
  if (seconds) {
    length = t('portal.lesson.minutes', { n: Math.max(1, Math.round(seconds / 60)) })
  } else if (questions) length = t('portal.lesson.questions', { count: questions })
  else if (slides) length = t('portal.lesson.slides', { count: slides })
  const purpose = t(purposeOf(item))
  return length === null ? purpose : `${purpose}, ${length}`
}
