import { describe, expect, it } from 'vitest'
import { translate } from '../i18n/translate'
import { PURPOSE_KEY, purposeOf } from './purpose'

// The whole table of the lesson page: what a material is for, by its fields,
// and the words for it in both languages.
const TABLE: [string, string | null, string, string, string, string][] = [
  // kind, task_type, source_type → purpose, uk, en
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
  ['material', null, 'hologram', 'material', 'Матеріал', 'Material'],
  // A name every object has is not a purpose.
  ['material', null, 'constructor', 'material', 'Матеріал', 'Material'],
]

describe('purposeOf', () => {
  it.each(TABLE)('%s / %s / %s → %s', (kind, task_type, source_type, purpose, uk, en) => {
    const found = purposeOf({ kind, task_type, source_type } as Parameters<typeof purposeOf>[0])
    expect(found).toBe(purpose)
    expect(translate('uk', PURPOSE_KEY[found])).toBe(uk)
    expect(translate('en', PURPOSE_KEY[found])).toBe(en)
  })
})
