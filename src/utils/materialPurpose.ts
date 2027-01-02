import type { MessageKey } from '../i18n/translate'
import type { AuthoredDocumentSummary, MaterialPurpose } from '../types/api'

// What a material is for, as its author says it. One list of codes and words
// for both apps: the author picks the very words the student reads beside the
// step. The portal imports this module, so it takes nothing from the author app.

const WORDS: Record<MaterialPurpose, MessageKey> = {
  lecture_video: 'portal.lesson.purpose.lectureVideo',
  short_test: 'portal.lesson.purpose.shortTest',
  slides: 'portal.lesson.purpose.slides',
  notes: 'portal.lesson.purpose.notes',
  lesson_test: 'portal.lesson.purpose.lessonTest',
  homework: 'portal.lesson.purpose.requiredHomework',
  extra_homework: 'portal.lesson.purpose.extraHomework',
  task_data: 'portal.lesson.purpose.taskData',
}

const BY_CODE = new Map<string, MessageKey>(Object.entries(WORDS))

/**
 * The words for a code, by the task type of the material. Null without a
 * purpose, and for a code the server added after this version. A project's
 * «homework» reads «project»: to the author the code says "required", the
 * student is not to take it for homework.
 */
export function purposeKey(
  code: string | null | undefined,
  taskType?: string | null,
): MessageKey | null {
  if (code === 'homework' && taskType === 'project') return 'portal.lesson.purpose.project'
  return BY_CODE.get(code ?? '') ?? null
}

/** The codes the author is offered for a material of this sort. */
export function purposeOptions(
  material: Pick<AuthoredDocumentSummary, 'source_type' | 'task_type'>,
): MaterialPurpose[] {
  if (material.task_type === 'test' || material.source_type === 'test_object') {
    return ['short_test', 'lesson_test']
  }
  if (material.task_type) return ['homework', 'extra_homework']
  return ['lecture_video', 'slides', 'notes', 'task_data']
}

/**
 * Whether the author is asked at all: students see no methodological material,
 * the server itself says what a data file is for, and an older server has no
 * such field.
 */
export function asksPurpose(
  material: Pick<AuthoredDocumentSummary, 'purpose' | 'material_role' | 'source_type'>,
): boolean {
  return (
    material.purpose !== undefined &&
    material.material_role !== 'methodological' &&
    material.source_type !== 'data'
  )
}

/** A step the student's progress through a lesson does not count. */
export function isNotCounted(code: string): boolean {
  return code === 'extra_homework' || code === 'task_data'
}
