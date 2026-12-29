import { afterEach, describe, expect, it, vi } from 'vitest'
import { archiveName, UnreadableFiles, workOf } from './work'

// The tests run in Node; the app has no types of it.
declare const process: { env: Record<string, string | undefined> }
const ZONE = process.env.TZ
afterEach(() => {
  process.env.TZ = ZONE
  vi.useRealTimers()
})

const files = () => [
  new File(['print()'.repeat(50)], 'main.py', { lastModified: 1 }),
  new File(['готово'], 'звіт.txt', { lastModified: 2 }),
  new File([''], 'Makefile', { lastModified: 3 }),
]
const bytes = async (work: File) => new Uint8Array(await work.arrayBuffer()).join()

describe('the archive of several files', () => {
  // The server knows the same work by its bytes: another byte, and the student
  // pays for a review they already have.
  it('is the same to the byte: any order, any day, any time zone', async () => {
    const [a, b, c] = files() as [File, File, File]
    const first = await bytes(await workOf([a, b, c]))
    vi.useFakeTimers({ toFake: ['Date'] })
    for (const [zone, day] of [
      ['America/New_York', '2026-12-30T03:00:00Z'],
      ['Asia/Tokyo', '2027-07-01T20:00:00Z'],
      ['Pacific/Kiritimati', '2028-02-29T12:00:00Z'],
    ] as const) {
      process.env.TZ = zone
      vi.setSystemTime(new Date(day))
      expect(await bytes(await workOf([c, a, b]))).toBe(first)
      expect(await bytes(await workOf([b, c, a]))).toBe(first)
    }
  })

  // The server takes a file a hundred times smaller in the archive for a bomb: a
  // report of a loop, a thousand lines alike, is one.
  it('holds the files as they are, not compressed', async () => {
    const report = 'Hello, world!'.concat('_').repeat(1000)
    const work = await workOf([new File(['x'], 'main.py'), new File([report], 'run.txt')])
    expect(work.size).toBeGreaterThan(report.length)
    expect(await work.text()).toContain(report)
  })

  it('one file is not packed', async () => {
    const [main] = files()
    expect(await workOf([main!])).toBe(main)
  })

  it('names every file that could not be read', async () => {
    const [main, report, make] = files() as [File, File, File]
    for (const file of [report, make]) {
      file.arrayBuffer = () => Promise.reject(new DOMException('x', 'NotReadableError'))
    }
    const failed = await workOf([main, report, make]).catch((err: unknown) => err)
    expect(failed).toBeInstanceOf(UnreadableFiles)
    expect((failed as UnreadableFiles).files).toEqual([report, make])
  })
})

describe('the name of the archive', () => {
  it.each([
    ['both names', ['run.txt', 'main.py'], 'main.py + run.txt.zip'],
    ['exactly sixty characters', ['a'.repeat(28), 'b'.repeat(29)], `${'a'.repeat(28)} + ${'b'.repeat(29)}.zip`],
    ['sixty-one: the first and how many more', ['a'.repeat(29), 'b'.repeat(29)], `${'a'.repeat(29)} + 1.zip`],
    ['many', ['main.py', 'one_module.py', 'two_module.py', 'three_module.py', 'notes_for_you.txt'], 'main.py + 4.zip'],
    // The server never opens an upload whose own name begins like a file of
    // secrets, and `.env.example` is what the portal itself advises to add.
    ['a dotfile never comes first', ['.env.example', 'main.py'], 'main.py + .env.example.zip'],
    ['nor among dotfiles', ['.env.example', '.gitignore'], '.gitignore + .env.example.zip'],
    ['nor does a key', ['id_rsa', 'main.py'], 'main.py + id_rsa.zip'],
    // Else the server refuses the name of the archive, and does not say whose it is.
    ['a hidden character stays in the file alone', ['main.py', 'ru\u202en.txt'], 'main.py + run.txt.zip'],
    ['nor does it hide a name of secrets', ['\u200b.env.example', 'main.py'], 'main.py + .env.example.zip'],
  ])('%s', (_, names, expected) => {
    expect(archiveName(names)).toBe(expected)
  })
})
