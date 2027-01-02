import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { unzipSync, zipSync } from 'fflate'
import { PortalSubmitForm } from './PortalSubmitForm'
import { portalApi, PortalApiError } from '../api/portalClient'
import { resetPortalLanguages } from '../languages'
import { resetSubmissionPolicy } from '../submissionPolicy'
import type { PortalReviewEstimate } from '../types'

// Homework is several files, a project one archive: what is chosen, what is said
// before sending, and what exactly goes to the server. (A test answered with a
// file keeps its field: `PortalSubmitForm.test.tsx`.)

vi.mock('fflate', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fflate')>()
  return { ...actual, zipSync: vi.fn(actual.zipSync) }
})
vi.mock('../api/portalClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/portalClient')>()
  return {
    ...actual,
    portalApi: {
      ...actual.portalApi,
      estimateTask: vi.fn(),
      submitTask: vi.fn(),
      languages: vi.fn(),
      submissionPolicy: vi.fn(),
    },
  }
})

const estimateTask = vi.mocked(portalApi.estimateTask)
const submitTask = vi.mocked(portalApi.submitTask)

const MB = 1024 * 1024
const ACCEPT = ['.csv', '.docx', '.gz', '.md', '.pdf', '.py', '.tgz', '.txt', '.zip']
const PRICE: PortalReviewEstimate = {
  price_units: 5,
  available_units: 20,
  enough: true,
  missing_units: 0,
  charging_enabled: true,
  basis: 'file',
  paid_by: 'self',
}

const INPUT = /^(Вибрати файли|Додати ще файл|Вибрати архів|Вибрати інший архів)$/
const input = () => screen.getByLabelText<HTMLInputElement>(INPUT)
const choose = (...files: File[]) => fireEvent.change(input(), { target: { files } })
const file = (name: string, text = name) => new File([text], name)
const sized = (name: string, size: number) =>
  Object.defineProperty(file(name), 'size', { value: size })
/** A file its editor has saved again: the browser no longer reads the one chosen. */
function changeOnDisk(chosen: File) {
  const gone = () => Promise.reject(new DOMException('changed', 'NotReadableError'))
  chosen.arrayBuffer = gone
  chosen.slice = () => Object.assign(new Blob(), { arrayBuffer: gone })
}

const send = () => screen.getByRole('button', { name: 'Надіслати на перевірку' })
const names = () => screen.queryAllByRole('listitem').map((li) => li.querySelector('span')?.textContent)
const rowOf = (name: string) => screen.getByText(name, { selector: 'li span' }).closest('li')!
/** The files the price was asked for, without the questions of no file. */
const priced = () => estimateTask.mock.calls.flatMap(([, asked]) => (asked ? [asked] : []))
const sent = () => submitTask.mock.calls.map(([, body]) => body.get('file') as File)
const bytes = async (of: File) => [...new Uint8Array(await of.arrayBuffer())]
const unpacked = async (of: File) =>
  Object.fromEntries(
    Object.entries(unzipSync(Uint8Array.from(await bytes(of)))).map(([name, data]) => [
      name,
      new TextDecoder().decode(data),
    ]),
  )

async function openForm(taskType = 'task', onSubmitted = vi.fn()) {
  const view = render(
    <PortalSubmitForm taskId="task-1" taskType={taskType} attempted={false} onSubmitted={onSubmitted} />,
  )
  // The policy, the languages and the typical price have come.
  await act(async () => {})
  return view
}

beforeEach(() => {
  vi.clearAllMocks()
  resetPortalLanguages()
  resetSubmissionPolicy()
  vi.mocked(portalApi.languages).mockResolvedValue({ items: [], total: 0 })
  vi.mocked(portalApi.submissionPolicy).mockResolvedValue({
    policies: {
      test: { max_bytes: 10 * MB, accept: ACCEPT, archive_only: false },
      short_task: { max_bytes: 10 * MB, accept: ACCEPT, archive_only: false },
      task: { max_bytes: 10 * MB, accept: ACCEPT, archive_only: false },
      project: { max_bytes: 100 * MB, accept: ACCEPT, archive_only: true },
    },
  })
  estimateTask.mockResolvedValue(PRICE)
  submitTask.mockResolvedValue({ submission_id: 's1', status: 'received', duplicate: false })
})

describe('what is chosen', () => {
  it('homework: several at once, and one more', async () => {
    await openForm()
    expect(
      screen.getByText('Можна вибрати кілька файлів одразу, архів робити не треба.'),
    ).toBeVisible()
    expect(input()).toHaveAccessibleName('Вибрати файли')
    expect(input().multiple).toBe(true)
    expect(input().accept).toBe(ACCEPT.join(','))
    expect(send()).toBeDisabled()
    choose(file('main.py'), file('run.txt'))
    expect(names()).toEqual(['main.py', 'run.txt'])
    expect(input()).toHaveAccessibleName('Додати ще файл')
    choose(file('data.csv'))
    expect(names()).toEqual(['main.py', 'run.txt', 'data.csv'])
    expect(send()).toBeInTheDocument()
  })

  it('a file of the same name takes the place of the one before', async () => {
    await openForm()
    choose(file('main.py', 'old'), file('run.txt'))
    choose(file('main.py', 'new'))
    expect(names()).toEqual(['main.py', 'run.txt'])
    await waitFor(() => expect(send()).toBeEnabled())
    fireEvent.click(send())
    await waitFor(() => expect(sent()).toHaveLength(1))
    expect(await unpacked(sent()[0]!)).toEqual({ 'main.py': 'new', 'run.txt': 'run.txt' })
  })

  it('the cross removes one; the focus is not lost', async () => {
    await openForm()
    choose(file('main.py'), file('run.txt'))
    fireEvent.click(screen.getByRole('button', { name: 'Прибрати main.py' }))
    expect(names()).toEqual(['run.txt'])
    expect(input()).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Прибрати run.txt' }))
    expect(names()).toEqual([])
    expect(input()).toHaveAccessibleName('Вибрати файли')
    expect(send()).toBeDisabled()
  })

  it('the picker closed without a choice changes nothing', async () => {
    await openForm()
    choose(file('main.py'))
    choose()
    expect(names()).toEqual(['main.py'])
  })

  it('a project is one archive, and another takes its place', async () => {
    await openForm('project')
    expect(
      screen.getByText('Проєкт, будь ласка, здавайте одним архівом: .zip або .tar.gz.'),
    ).toBeVisible()
    expect(input()).toHaveAccessibleName('Вибрати архів')
    expect(input().multiple).toBe(false)
    choose(file('one.zip'))
    expect(input()).toHaveAccessibleName('Вибрати інший архів')
    const second = file('two.zip')
    choose(second)
    expect(names()).toEqual(['two.zip'])
    await waitFor(() => expect(send()).toBeEnabled())
    fireEvent.click(send())
    await waitFor(() => expect(sent()).toEqual([second]))
  })
})

describe('dragging', () => {
  const carrying = (...files: File[]) => ({
    dataTransfer: { files, items: [], types: ['Files'], dropEffect: 'none' },
  })
  /** As a browser gives them: a folder is a file too, and only its item tells. */
  const withFolder = (folder: string, ...files: File[]) => ({
    dataTransfer: {
      files: [...files, file(folder)],
      items: [...files, file(folder)].map((it, i) => ({
        kind: 'file',
        getAsFile: () => it,
        webkitGetAsEntry: () => ({ isDirectory: i === files.length }),
      })),
      types: ['Files'],
      dropEffect: 'none',
    },
  })
  const frame = () => input().closest('[data-drop]')!

  it('into the frame: the files are chosen', async () => {
    await openForm()
    choose(file('main.py'))
    fireEvent.drop(frame(), carrying(file('run.txt'), file('data.csv')))
    expect(names()).toEqual(['main.py', 'run.txt', 'data.csv'])
  })

  it('past the frame: the browser does not open the file, and nothing is lost', async () => {
    await openForm()
    choose(file('main.py'))
    fireEvent.change(screen.getByLabelText('Коментар'), { target: { value: 'питання' } })
    for (const type of ['dragOver', 'drop'] as const) {
      const event = createEvent[type](document.body, carrying(file('run.txt')))
      fireEvent(document.body, event)
      expect(event.defaultPrevented).toBe(true)
    }
    expect(names()).toEqual(['main.py'])
    expect(screen.getByLabelText('Коментар')).toHaveValue('питання')
  })

  it('text dragged to the comment is not our business; nor is anything once the form is gone', async () => {
    const { unmount } = await openForm()
    const words = { dataTransfer: { files: [], items: [], types: ['text/plain'] } }
    const over = createEvent.dragOver(screen.getByLabelText('Коментар'), words)
    fireEvent(screen.getByLabelText('Коментар'), over)
    expect(over.defaultPrevented).toBe(false)
    unmount()
    const after = createEvent.dragOver(document.body, carrying(file('run.txt')))
    fireEvent(document.body, after)
    expect(after.defaultPrevented).toBe(false)
  })

  it('a project takes one: of several dropped at once the student leaves theirs', async () => {
    await openForm('project')
    const said = 'Проєкт, будь ласка, здавайте одним архівом: .zip або .tar.gz.'
    expect(screen.getAllByText(said)).toHaveLength(1)
    fireEvent.drop(frame(), carrying(file('one.zip'), file('two.zip')))
    expect(names()).toEqual(['one.zip', 'two.zip'])
    expect(screen.getAllByText(said)).toHaveLength(2)
    expect(screen.queryByText(/Архів здають окремо/)).toBeNull()
    await act(async () => {})
    expect(send()).toBeDisabled()
    expect(priced()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Прибрати one.zip' }))
    expect(screen.getAllByText(said)).toHaveLength(1)
    await waitFor(() => expect(send()).toBeEnabled())
    expect(priced().map((f) => f.name)).toEqual(['two.zip'])
  })

  it.each(['short_task', 'project'])('a folder is not taken, and it is said: %s', async (type) => {
    await openForm(type)
    fireEvent.drop(frame(), withFolder('src'))
    expect(names()).toEqual(['src'])
    expect(screen.getByText('Цей формат файла не приймається.')).toBeVisible()
    expect(send()).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Прибрати src' }))
    expect(screen.queryByText('Цей формат файла не приймається.')).toBeNull()
    expect(priced()).toEqual([])
  })

  it('files dropped with a folder are chosen beside it', async () => {
    await openForm()
    fireEvent.drop(frame(), withFolder('src', file('main.py'), file('run.txt')))
    expect(names()).toEqual(['main.py', 'run.txt', 'src'])
    fireEvent.click(screen.getByRole('button', { name: 'Прибрати src' }))
    await waitFor(() => expect(send()).toBeEnabled())
  })
})

describe('what goes to the server', () => {
  it('files that could not be packed do not leave the student before a dead button', async () => {
    vi.mocked(zipSync).mockImplementationOnce(() => {
      throw new RangeError('Array buffer allocation failed')
    })
    await openForm()
    choose(file('main.py'), file('run.txt'))
    expect(await screen.findAllByText(/^Схоже, файл змінився/)).toHaveLength(2)
    choose(file('main.py'), file('run.txt'))
    await waitFor(() => expect(send()).toBeEnabled())
    expect(screen.queryByText(/^Схоже, файл змінився/)).toBeNull()
  })

  it('one file: that very file, for the price and for the review', async () => {
    await openForm()
    const main = file('main.py')
    choose(main)
    await waitFor(() => expect(send()).toBeEnabled())
    fireEvent.click(send())
    await waitFor(() => expect(sent()).toHaveLength(1))
    expect(priced()).toEqual([main])
    expect(sent()[0]!.name).toBe('main.py')
    expect(await bytes(sent()[0]!)).toEqual(await bytes(main))
  })

  it('two: one archive, the same bytes whatever the order, for the price and for the review', async () => {
    const orders = [
      [file('main.py', 'print()'), file('звіт про роботу.txt', 'готово')],
      [file('звіт про роботу.txt', 'готово'), file('main.py', 'print()')],
    ]
    for (const chosen of orders) {
      const { unmount } = await openForm()
      choose(...chosen)
      await waitFor(() => expect(send()).toBeEnabled())
      fireEvent.click(send())
      await waitFor(() => expect(screen.getByText(/Рішення надіслано/)).toBeVisible())
      unmount()
    }
    const all = [...priced(), ...sent()]
    expect(all).toHaveLength(4)
    for (const one of all) {
      expect(one.name).toBe('main.py + звіт про роботу.txt.zip')
      expect(await bytes(one)).toEqual(await bytes(all[0]!))
    }
    expect(await unpacked(all[0]!)).toEqual({ 'main.py': 'print()', 'звіт про роботу.txt': 'готово' })
  })

  it('the price of the files on screen: one more file, and it is asked again', async () => {
    await openForm()
    choose(file('main.py'))
    await waitFor(() => expect(priced()).toHaveLength(1))
    choose(file('run.txt'))
    // No sending at the price of one file.
    expect(send()).toBeDisabled()
    await waitFor(() => expect(priced()).toHaveLength(2))
    expect(Object.keys(await unpacked(priced()[1]!))).toEqual(['main.py', 'run.txt'])
    fireEvent.click(screen.getByRole('button', { name: 'Прибрати run.txt' }))
    await waitFor(() => expect(priced()).toHaveLength(3))
    expect(priced()[2]!.name).toBe('main.py')
  })

  it('pressed twice: one request; and the files stay as they are while it goes', async () => {
    let settle!: () => void
    submitTask.mockReturnValue(
      new Promise((resolve) => {
        settle = () => resolve({ submission_id: 's1', status: 'received', duplicate: false })
      }),
    )
    const onSubmitted = vi.fn()
    await openForm('task', onSubmitted)
    choose(file('main.py'), file('run.txt'))
    await waitFor(() => expect(send()).toBeEnabled())
    const form = input().closest('form')!
    fireEvent.click(send())
    fireEvent.submit(form)
    fireEvent.submit(form)
    await waitFor(() => expect(submitTask).toHaveBeenCalled())
    expect(input()).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Прибрати run.txt' })).toBeDisabled()
    fireEvent.drop(input().closest('[data-drop]')!, {
      dataTransfer: { files: [file('late.py')], items: [], types: ['Files'] },
    })
    fireEvent.submit(form)
    expect(names()).toEqual(['main.py', 'run.txt'])
    await act(async () => settle())
    expect(submitTask).toHaveBeenCalledTimes(1)
    expect(onSubmitted).toHaveBeenCalledTimes(1)
    expect(names()).toEqual([])
  })
})

describe('said before sending, without asking the server', () => {
  const DOCUMENT =
    'Документ Word чи PDF здають окремо, без інших файлів. Будь ласка, приберіть решту файлів або збережіть текст у форматі .txt чи .md.'
  const ARCHIVE =
    'Архів здають окремо, без інших файлів. Будь ласка, приберіть решту файлів або додайте їх в архів.'
  const FORMAT = 'Цей формат файла не приймається.'

  it.each([
    ['a Word document with others', ['main.py', 'звіт.docx'], 'звіт.docx', DOCUMENT],
    ['a PDF with others', ['main.py', 'REPORT.PDF'], 'REPORT.PDF', DOCUMENT],
    ['a .zip with others', ['main.py', 'work.zip'], 'work.zip', ARCHIVE],
    ['a .tar.gz with others', ['main.py', 'work.tar.gz'], 'work.tar.gz', ARCHIVE],
    ['a .tgz with others', ['main.py', 'work.tgz'], 'work.tgz', ARCHIVE],
    ['a format not taken', ['main.py', 'photo.PNG'], 'photo.PNG', FORMAT],
    ['a format not taken, alone', ['photo.png'], 'photo.png', FORMAT],
  ])('%s', async (_, chosen, bad, words) => {
    await openForm()
    choose(...chosen.map((name) => file(name)))
    expect(within(rowOf(bad)).getByText(words)).toBeVisible()
    expect(screen.getAllByText(words)).toHaveLength(1)
    await act(async () => {})
    expect(send()).toBeDisabled()
    fireEvent.submit(input().closest('form')!)
    await act(async () => {})
    expect(priced()).toEqual([])
    expect(submitTask).not.toHaveBeenCalled()
    // The way out the words name.
    if (chosen.length === 1) return
    fireEvent.click(screen.getByRole('button', { name: 'Прибрати main.py' }))
    if (words === FORMAT) expect(within(rowOf(bad)).getByText(words)).toBeVisible()
    else {
      expect(screen.queryByText(words)).toBeNull()
      await waitFor(() => expect(send()).toBeEnabled())
    }
  })

  // One loose file used to reach the server, which takes a project as an archive only.
  it.each(['main.py', 'звіт.docx', 'Makefile', 'data.csv.gz'])('a project is an archive, not %s', async (name) => {
    const ONE = 'Проєкт, будь ласка, здавайте одним архівом: .zip або .tar.gz.'
    await openForm('project')
    choose(file(name))
    expect(within(rowOf(name)).getByText(ONE)).toBeVisible()
    await act(async () => {})
    expect(send()).toBeDisabled()
    fireEvent.submit(input().closest('form')!)
    await act(async () => {})
    expect(priced()).toEqual([])
    expect(submitTask).not.toHaveBeenCalled()
    for (const archive of ['work.zip', 'work.tar.gz', 'WORK.TGZ', 'Dockerfile.zip']) {
      choose(file(archive))
      expect(within(rowOf(archive)).queryByText(ONE)).toBeNull()
      await waitFor(() => expect(send()).toBeEnabled())
    }
  })

  it('what is wrong with a file is read out with its own row', async () => {
    await openForm()
    choose(file('main.py'), file('звіт.docx'), file('photo.png'))
    const cross = (name: string) => screen.getByRole('button', { name: `Прибрати ${name}` })
    expect(cross('звіт.docx')).toHaveAccessibleDescription(DOCUMENT)
    expect(cross('photo.png')).toHaveAccessibleDescription(FORMAT)
    expect(cross('main.py')).not.toHaveAttribute('aria-describedby')
  })

  // So is one the server opens by its name; the portal itself asks for .env.example,
  // in place of a file of secrets.
  it('a file without an extension is the server’s to judge', async () => {
    const all = ['.env', '.env.example', 'Dockerfile.prod', 'Makefile', 'main.py']
    await openForm()
    choose(...all.map((name) => file(name)))
    await waitFor(() => expect(send()).toBeEnabled())
    expect(Object.keys(await unpacked(priced()[0]!)).sort()).toEqual(all)
  })

  it('together too large: said under the list', async () => {
    await openForm()
    choose(sized('a.csv', 6 * MB), sized('b.csv', 6 * MB))
    const words = screen.getByText(
      'Разом ці файли завеликі: можна надіслати до 10 МБ. Спробуйте, будь ласка, прибрати зайве.',
    )
    expect(words.closest('li')).toBeNull()
    await act(async () => {})
    expect(send()).toBeDisabled()
    expect(priced()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Прибрати a.csv' }))
    expect(screen.queryByText(/завеликі/)).toBeNull()
  })

  describe('one too large for the archive of several', () => {
    const WORDS =
      'Цей файл завеликий, щоб здати його разом з іншими: можна до 5,0 МБ. Будь ласка, зменшіть його або здайте окремо.'
    const capped = (max_member_bytes?: number) => {
      const kind = { max_bytes: 10 * MB, accept: ACCEPT, archive_only: false, max_member_bytes }
      const policies = { test: kind, short_task: kind, task: kind, project: { ...kind, archive_only: true } }
      vi.mocked(portalApi.submissionPolicy).mockResolvedValue({ policies })
    }

    it('said under it alone, and nothing is asked or sent', async () => {
      capped(5 * MB)
      await openForm()
      choose(sized('data.csv', 5 * MB + 1), file('main.py'), sized('fits.csv', 1 * MB))
      expect(within(rowOf('data.csv')).getByText(WORDS)).toBeVisible()
      expect(screen.getAllByText(WORDS)).toHaveLength(1)
      await act(async () => {})
      expect(send()).toBeDisabled()
      expect(priced()).toEqual([])
      fireEvent.submit(send().closest('form')!)
      await act(async () => {})
      expect(submitTask).not.toHaveBeenCalled()
      // The way on it speaks of: without the others.
      fireEvent.click(screen.getByRole('button', { name: 'Прибрати main.py' }))
      fireEvent.click(screen.getByRole('button', { name: 'Прибрати fits.csv' }))
      expect(screen.queryByText(WORDS)).toBeNull()
      await waitFor(() => expect(send()).toBeEnabled())
    })

    it('one without an extension too', async () => {
      capped(5 * MB)
      await openForm()
      choose(sized('Makefile', 6 * MB), file('main.py'))
      expect(within(rowOf('Makefile')).getByText(WORDS)).toBeVisible()
    })

    it('exactly as large as may be is not', async () => {
      capped(5 * MB)
      await openForm()
      choose(sized('data.csv', 5 * MB), file('main.py'))
      expect(screen.queryByText(WORDS)).toBeNull()
    })

    it.each([
      ['alone', 5 * MB, ['data.csv']],
      ['an older server, which does not say', undefined, ['data.csv', 'main.py']],
    ])('%s: as it was', async (_, max, names_) => {
      capped(max)
      await openForm()
      choose(...names_.map((name) => (name === 'data.csv' ? sized(name, 6 * MB) : file(name))))
      expect(screen.queryByText(/завеликий/)).toBeNull()
      await waitFor(() => expect(send()).toBeEnabled())
    })

    it('a project is one archive: its own cap alone', async () => {
      capped(5 * MB)
      await openForm('project')
      choose(sized('work.zip', 6 * MB))
      expect(screen.queryByText(/завеликий/)).toBeNull()
      await waitFor(() => expect(send()).toBeEnabled())
    })
  })

  it('one too large: the words it had', async () => {
    await openForm()
    choose(sized('a.csv', 11 * MB))
    expect(within(rowOf('a.csv')).getByText('Файл завеликий — максимум 10 МБ.')).toBeVisible()
    await act(async () => {})
    expect(send()).toBeDisabled()
    expect(priced()).toEqual([])
  })
})

describe('a file changed after it was chosen', () => {
  const CHANGED =
    'Схоже, файл змінився після того, як ви його вибрали. Виберіть його, будь ласка, ще раз.'

  it.each([
    ['alone', ['main.py']],
    ['among others', ['main.py', 'run.txt']],
  ])('%s and cannot be read: said under it, nothing sent; chosen again, it goes', async (_, chosen) => {
    await openForm()
    const files = chosen.map((name) => file(name))
    choose(...files)
    await waitFor(() => expect(send()).toBeEnabled())
    changeOnDisk(files[0]!)
    const above = { top: -300, bottom: -260 } as DOMRect
    const place = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(above)
    const shown = vi.spyOn(Element.prototype, 'scrollIntoView')
    fireEvent.click(send())
    const words = await within(rowOf('main.py')).findByText(CHANGED)
    expect(words).toBeVisible()
    // The button is at the foot of the form, the row above the screen by then.
    expect(shown.mock.contexts).toContain(words)
    shown.mockRestore()
    place.mockRestore()
    expect(screen.queryByText(/Перевірте зʼєднання/)).toBeNull()
    expect(submitTask).not.toHaveBeenCalled()
    expect(send()).toBeDisabled()
    choose(file('main.py', 'corrected'))
    expect(screen.queryByText(CHANGED)).toBeNull()
    await waitFor(() => expect(send()).toBeEnabled())
    fireEvent.click(send())
    await waitFor(() => expect(sent()).toHaveLength(1))
  })

  it('it is known already when the price is asked', async () => {
    await openForm()
    const main = file('main.py')
    changeOnDisk(main)
    choose(main, file('run.txt'))
    expect(await within(rowOf('main.py')).findByText(CHANGED)).toBeVisible()
    expect(priced()).toEqual([])
    expect(send()).toBeDisabled()
  })

  it('and still read, as some browsers do: what it holds now is sent', async () => {
    await openForm()
    const main = file('main.py', 'draft')
    choose(main, file('run.txt'))
    await waitFor(() => expect(send()).toBeEnabled())
    main.arrayBuffer = () => file('main.py', 'corrected').arrayBuffer()
    fireEvent.click(send())
    await waitFor(() => expect(sent()).toHaveLength(1))
    expect((await unpacked(sent()[0]!))['main.py']).toBe('corrected')
  })
})

describe('refused by the server', () => {
  const refusal = (code: string, not_opened: { path: string; reason: string; size: number }[] = []) =>
    new PortalApiError(422, 'portal api 422', { detail: { code, details: 'English', not_opened } })
  const NAME =
    'В імені файла є приховані або пошкоджені символи, тому ми не змогли його прийняти. Перейменуйте, будь ласка, файл і здайте ще раз.'
  const SECRETS = /^Файл не відкривали: такі файли зазвичай містять секрети/
  const secret = { path: '.env', reason: 'may_contain_secrets', size: 12 }

  describe.each(['the price', 'the review'])('%s', (door) => {
    async function refusedWith(error: PortalApiError) {
      await openForm()
      if (door === 'the price') estimateTask.mockRejectedValue(error)
      else submitTask.mockRejectedValue(error)
      choose(file('main.py'), file('run.txt'))
      if (door === 'the price') return
      await waitFor(() => expect(send()).toBeEnabled())
      fireEvent.click(send())
    }

    it('a name with hidden characters: what to do, and which file', async () => {
      await refusedWith(
        refusal('suspicious_file_name', [
          { path: 'ma-in.py', reason: 'suspicious_file_name', size: 7 },
        ]),
      )
      expect(await screen.findByText(NAME)).toBeVisible()
      expect(screen.getByText('ma-in.py')).toBeVisible()
      expect(names().slice(0, 2)).toEqual(['main.py', 'run.txt'])
    })

    it('nothing but files that may hold secrets: said so, and not "no text"', async () => {
      await refusedWith(refusal('empty_document', [secret]))
      expect(await screen.findByText(SECRETS)).toBeVisible()
      expect(screen.getByText('.env')).toBeVisible()
      expect(screen.queryByText(/немає тексту для перевірки/)).toBeNull()
    })

    it('files named in a shape not known here: the sentence, and the page stays', async () => {
      const odd = [null, { path: { name: 'a.png' }, reason: 3 }] as unknown as (typeof secret)[]
      await refusedWith(refusal('empty_document', [...odd, secret]))
      expect(await screen.findByText(SECRETS)).toBeVisible()
      expect(names().slice(0, 2)).toEqual(['main.py', 'run.txt'])
    })

    it('files left closed for different reasons: each with its own', async () => {
      await refusedWith(
        refusal('empty_document', [secret, { path: 'a.png', reason: 'forbidden_type', size: 9 }]),
      )
      expect(await screen.findByText(/немає тексту для перевірки/)).toBeVisible()
      expect(screen.getByText('a.png').closest('li')).toHaveTextContent('Формат не підтримується.')
      expect(screen.getByText('.env').closest('li')).toHaveTextContent(/містять секрети/)
    })
  })

  it('the same work again', async () => {
    submitTask.mockResolvedValue({ submission_id: 's0', status: 'completed', duplicate: true })
    await openForm()
    choose(file('main.py'))
    await waitFor(() => expect(send()).toBeEnabled())
    fireEvent.click(send())
    expect(
      await screen.findByText('Цю роботу ви вже здавали, тож нової спроби ми не створювали.'),
    ).toBeVisible()
    expect(send()).toBeDisabled()
    choose(file('run.txt'))
    await waitFor(() => expect(send()).toBeEnabled())
  })
})
