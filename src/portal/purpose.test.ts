import { describe, expect, it } from 'vitest'
import { translate } from '../i18n/translate'
import { kindOf, purposeOf } from './purpose'

// The whole table of the lesson page: what a material is, by its fields, and the
// words for it in both languages where its author has said nothing.
const TABLE: [string, string | null, string, string, string, string][] = [
  // kind, task_type, source_type → its kind, uk, en
  ['task', 'test', 'test_object', 'test', 'Тест', 'Test'],
  ['task', 'test', 'text', 'test', 'Тест', 'Test'],
  ['task', 'project', 'code', 'project', 'Проєкт', 'Project'],
  ['task', 'task', 'text', 'homework', 'Домашнє завдання', 'Homework'],
  ['task', 'short_task', 'video', 'homework', 'Домашнє завдання', 'Homework'],
  ['task', null, 'text', 'homework', 'Домашнє завдання', 'Homework'],
  ['material', null, 'video', 'video', 'Навчальне відео', 'Video lesson'],
  ['material', null, 'audio', 'audio', 'Аудіозапис', 'Audio recording'],
  ['material', null, 'presentation', 'presentation', 'Презентація', 'Presentation'],
  ['material', null, 'text', 'text', 'Текст', 'Text'],
  ['material', null, 'web', 'web', 'Вебсторінка', 'Web page'],
  ['material', null, 'code', 'code', 'Код', 'Code'],
  ['material', null, 'data', 'data', 'Матеріал', 'Material'],
  ['material', null, 'hologram', 'material', 'Матеріал', 'Material'],
  // A name every object has is not a kind.
  ['material', null, 'constructor', 'material', 'Матеріал', 'Material'],
]

describe('kindOf', () => {
  it.each(TABLE)('%s / %s / %s → %s', (kind, task_type, source_type, found, uk, en) => {
    const item = { kind, task_type, source_type } as Parameters<typeof purposeOf>[0]
    expect(kindOf(item)).toBe(found)
    expect(translate('uk', purposeOf(item))).toBe(uk)
    expect(translate('en', purposeOf(item))).toBe(en)
  })
})

describe('purposeOf', () => {
  it.each([
    ['lecture_video', 'Навчальне відео', 'Lesson video'],
    ['short_test', 'Короткий тест', 'Short test'],
    ['slides', 'Презентація', 'Presentation'],
    ['notes', 'Конспект', 'Notes'],
    ['lesson_test', 'Тест до заняття', 'Lesson test'],
    ['homework', "Домашнє завдання, обов'язкове", 'Homework, required'],
    ['extra_homework', 'Додаткове завдання, за бажанням', 'Extra task, optional'],
    ['task_data', 'Файл до завдання', 'File for the task'],
    [null, 'Код', 'Code'],
    ['a code of a later server', 'Код', 'Code'],
  ])('the author said %s → «%s»', (purpose, uk, en) => {
    const item = { kind: 'material', task_type: null, source_type: 'code', purpose } as const
    expect(translate('uk', purposeOf(item))).toBe(uk)
    expect(translate('en', purposeOf(item))).toBe(en)
    // Whatever it is called, it works as what it is.
    expect(kindOf(item)).toBe('code')
  })
})
