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

/** Null without a purpose, and for a code the server added after this version. */
export function purposeKey(code: string | null | undefined): MessageKey | null {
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
 * and an older server has no such field.
 */
export function asksPurpose(
  material: Pick<AuthoredDocumentSummary, 'purpose' | 'material_role'>,
): boolean {
  return material.purpose !== undefined && material.material_role !== 'methodological'
}

/** A step the student's progress through a lesson does not count. */
export function isNotCounted(code: string): boolean {
  return code === 'extra_homework' || code === 'task_data'
}
