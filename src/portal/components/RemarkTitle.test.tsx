import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { RemarkTitle } from './RemarkTitle'

// The name of a remark over the replies to it: its first sentence, without the marks
// of Markdown, and cut, if it has to be, between words.

/** The title as it is read, with its code in angle brackets. */
function titleOf(what: string): string {
  const { container } = render(<RemarkTitle what={what} />)
  for (const code of container.querySelectorAll('code')) code.textContent = `‹${code.textContent}›`
  // As the browser shows it.
  return container.textContent!.replace(/\s+/g, ' ').trim()
}

const LONG =
  'У файлі `### Context` та `### Done when` відсутній заголовок `### Constraints`, без якого перевірка не знає, чого робити не можна, і тому пропускає рядки'

describe('the title of a remark', () => {
  it.each([
    ['a sentence', 'Назвіть змінну зрозуміліше.', 'Назвіть змінну зрозуміліше.'],
    ['the first of two', 'Перше речення! Друге речення.', 'Перше речення!'],
    ['no end to it', 'Назвіть змінну зрозуміліше', 'Назвіть змінну зрозуміліше'],
    ['nothing', '', ''],
    ['code', 'У `app.py` немає `main()`. Додайте.', 'У ‹app.py› немає ‹main()›.'],
    ['code with the marks of Markdown', 'Немає `### Context` і `**kwargs`.', 'Немає ‹### Context› і ‹**kwargs›.'],
    ['code with a backtick', 'Зайве ``a ` b``.', 'Зайве ‹a ` b›.'],
    ['words in bold, slanted, struck out', '**Важливо:** *не* ~~так~~ __інакше__.', 'Важливо: не так інакше.'],
    ['code in bold', '**`x` зайве**.', '‹x› зайве.'],
    ['a link', 'За [PEP 8](https://peps.python.org/pep-0008/) — чотири пробіли.', 'За PEP 8 — чотири пробіли.'],
    ['a heading', '### Назви змінних\nНезрозумілі. Змініть.', 'Назви змінних Незрозумілі.'],
    ['a list', '- перше\n- `друге`', 'перше ‹друге›'],
    ['a line broken', 'Назвіть\nзмінну  зрозуміліше.', 'Назвіть змінну зрозуміліше.'],
    ['a line broken on purpose', 'перше  \nдруге', 'перше друге'],
    ['a block of code', 'Замініть\n\n```python\nx = 1. \ny = 2\n```\n\nна константу. Так.', 'Замініть ‹x = 1. y = 2› на константу.'],
    ['a tag', 'Тег <b>жирний</b> зайвий.', 'Тег <b>жирний</b> зайвий.'],
    ['names with underscores and stars', 'Додайте snake_case_name і 2 * 3 * 4.', 'Додайте snake_case_name і 2 * 3 * 4.'],
  ])('%s', (_, what, title) => {
    expect(titleOf(what)).toBe(title)
  })

  it.each([
    ['in a name', 'Файл app.py і версія v1.2 не збігаються. Далі.', 'Файл app.py і версія v1.2 не збігаються.'],
    ['in code', 'Крапка в `a. b` і `v1.2.` зайва. Далі.', 'Крапка в ‹a. b› і ‹v1.2.› зайва.'],
    ['in code at the end', 'Запустіть `app.py`. Далі.', 'Запустіть ‹app.py›.'],
  ])('a dot %s does not end the sentence', (_, what, title) => {
    expect(titleOf(what)).toBe(title)
  })

  it('a long one is cut between words, and the code is whole', () => {
    expect(titleOf(LONG)).toBe(
      'У файлі ‹### Context› та ‹### Done when› відсутній заголовок ‹### Constraints›, без якого перевірка не знає, чого робити не можна, і тому…',
    )
  })

  const words = (length: number) => 'слово '.repeat(40).slice(0, length)
  it.each([
    ['code that does not fit is left out', `${words(132)} \`a b c d e f g h\` далі.`, `${words(132).trim()}…`],
    ['no comma or bracket is left at the end', `${words(132)}, (\`a b c d e f g h\`) далі.`, `${words(132).trim()}…`],
    ['exactly as long as may be', `${words(138)}а.`, null],
    ['the same with no end to it', `${words(138)}аб`, null],
    ['what the browser does not show does not count', `${words(132)}${' '.repeat(9)}та ще.`, `${words(132)}та ще.`],
    ['one word', 'ж'.repeat(200), `${'ж'.repeat(140)}…`],
    ['one piece of code', `\`${'if abc: '.repeat(40)}\``, `‹${'if abc: '.repeat(17)}if›…`],
  ])('%s', (_, what, title) => {
    expect(titleOf(what)).toBe(title ?? what)
  })

  it.each(Array.from({ length: 60 }, (_, i) => i))('cut at any place, no word is torn: %i', (shift) => {
    const text = `${'я'.repeat(shift + 1)} ${'одна `друга.` третя, '.repeat(20)}`
    const title = titleOf(text)
    expect(title).toMatch(/(одна|‹друга\.›|третя)…$/)
    expect(title.replace(/[‹›…]/g, '').length).toBeLessThanOrEqual(140)
  })
})
