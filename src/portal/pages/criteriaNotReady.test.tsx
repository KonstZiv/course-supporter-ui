import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import type {
  PortalMaterialItem,
  PortalMaterialTreeNode,
  PortalReviewEstimate,
  PortalSubmissionListItem,
} from '../types'

// A task its author has not had the criteria composed for takes no works yet
// (``accepts_submissions`` false; 409 ``criteria_not_ready`` if the course on screen
// does not know): the words in place of the form, and nothing the student has begun
// is lost. Through the real router; the requests are mocked.

const api = vi.hoisted(() => ({
  me: vi.fn(),
  courseMaterials: vi.fn(),
  material: vi.fn(),
  submissions: vi.fn(),
  submission: vi.fn(),
  submitTask: vi.fn(),
  testStructure: vi.fn(),
  estimateTask: vi.fn(),
  submissionPolicy: vi.fn(),
  languages: vi.fn(),
  billingOutlook: vi.fn(),
}))
vi.mock('../api/portalClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/portalClient')>()
  return { ...actual, portalApi: { ...actual.portalApi, ...api } }
})
// The languages are read once and kept by the module; here every test has them.
vi.mock('../languages', () => ({
  getPortalLanguages: () =>
    Promise.resolve([
      { code: 'ukr', name_native: 'українська', name_en: 'Ukrainian' },
      { code: 'eng', name_native: 'English', name_en: 'English' },
    ]),
}))

import { PortalApp } from '../App'
import { PortalApiError } from '../api/portalClient'
import { submitErrorMessage } from '../submissionCodes'
import { PortalLanguageProvider } from '../components/PortalLanguageProvider'
import { rereadCourse } from '../hooks/useCourseTree'
import { usePortalLanguage } from '../stores/language'
import { usePortalSession } from '../stores/session'
import { useServiceStatus } from '../../serviceStatus/store'

const T = '019eda80-67ea-7060-b4c4-9dc85761690e'
const WORDS = {
  uk: 'Автор ще готує перевірку цього завдання. Виконувати його вже можна, а здати роботу — трохи згодом. Зазирніть, будь ласка, пізніше.',
  en: 'The author is still preparing the review for this assignment. You can already work on it; submitting will open a little later. Please check back.',
}
const SENT =
  'Роботу надіслано. Зазвичай перевірка триває кілька хвилин, а коли робіт багато — трохи довше, можливо, до кількох десятків хвилин. Результат зʼявиться тут сам, сторінку можна закрити.'
const shut = () => new PortalApiError(409, 'x', { detail: { code: 'criteria_not_ready', details: {} } })

const ATTEMPT: PortalSubmissionListItem = {
  id: 'a1',
  status: 'x',
  presentation: { state: 'reviewed', reason_code: null },
  score: 85,
  verdict: { passed: true, correctness: 'correct' },
  created_at: '2026-12-28T10:00:00Z',
  original_filename: 'a1.py',
  rejection: null,
  not_opened: [],
  recovered_encoding: null,
  attempt_no: 1,
}
const PRICE: PortalReviewEstimate = {
  price_units: 5,
  available_units: 20,
  enough: true,
  missing_units: 0,
  charging_enabled: true,
  basis: 'file',
  paid_by: 'self',
}

const treeWith = (more: Partial<PortalMaterialItem>): PortalMaterialTreeNode => ({
  id: 'r',
  title: 'Python Starter',
  order: 0,
  default_language: 'ukr',
  documents: [],
  children: [
    {
      id: 'n1',
      title: 'Вступ',
      order: 0,
      default_language: null,
      children: [],
      documents: [
        {
          id: 'h1',
          kind: 'task',
          label: 'Позивний',
          source_type: 'text',
          order: 0,
          task_type: 'task',
          base: null,
          overlay: { presentation: null, last: null, best: null },
          opened: true,
          ...more,
        },
      ],
    },
  ],
})
/** What the server says of the task from now on; undefined — it does not know the field. */
const doors = (accepts_submissions: boolean | undefined, more: Partial<PortalMaterialItem> = {}) =>
  api.courseMaterials.mockResolvedValue(treeWith({ accepts_submissions, ...more }))

const settle = () => act(async () => {})
const widthBefore = window.innerWidth
async function openStep(width = 1280) {
  window.innerWidth = width
  const router = createMemoryRouter([{ path: '*', element: <PortalApp /> }], {
    initialEntries: [`/${T}/courses/r/lessons/n1/h1`],
  })
  render(
    <PortalLanguageProvider>
      <RouterProvider router={router} />
    </PortalLanguageProvider>,
  )
  await screen.findByRole('heading', { level: 2, name: 'Позивний' })
  await settle()
  return router
}
/** The page is loaded anew: what is kept is what the tab keeps. */
async function reload() {
  cleanup()
  await openStep()
}

const words = () => screen.queryAllByText(WORDS.uk)
const field = () => screen.queryByLabelText(/^(Вибрати файли|Додати ще файл)$/)
const comment = () => screen.queryByLabelText<HTMLTextAreaElement>('Коментар')
const language = () => screen.getByLabelText<HTMLSelectElement>('Мова рецензії')
const send = () => screen.getByRole('button', { name: 'Надіслати на перевірку' })
const courseRead = () => api.courseMaterials.mock.calls.length
async function begin() {
  fireEvent.change(field()!, { target: { files: [new File(['x'], 'main.py')] } })
  fireEvent.change(comment()!, { target: { value: 'Чи добре?' } })
  fireEvent.change(language(), { target: { value: 'eng' } })
  await settle()
}
function expectKept() {
  expect(screen.getByText('main.py', { selector: 'li span' })).toBeVisible()
  expect(comment()).toHaveValue('Чи добре?')
  expect(language()).toHaveValue('eng')
}
/** The student asks for the attempts again; a new outcome has the course read again. */
async function news() {
  api.submissions.mockResolvedValue([ATTEMPT])
  fireEvent.click(screen.getByRole('button', { name: 'Оновити список спроб' }))
  await settle()
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  window.scrollTo = vi.fn() as typeof window.scrollTo
  Element.prototype.scrollIntoView = vi.fn()
  for (const mock of Object.values(api)) mock.mockReset()
  usePortalLanguage.setState({ language: 'uk', picked: false, syncedToken: null })
  useServiceStatus.setState(useServiceStatus.getInitialState())
  api.me.mockResolvedValue({ interface_language: 'ukr' })
  api.material.mockResolvedValue({ kind: 'external', url: 'https://example.com/x', slide_urls: null })
  api.submissions.mockResolvedValue([])
  api.submission.mockResolvedValue({
    ...ATTEMPT,
    review_markdown: 'Рецензія на a1',
    structure: null,
    delta: null,
    own_feedback: null,
  })
  api.submissionPolicy.mockResolvedValue({ policies: {} })
  api.estimateTask.mockResolvedValue(PRICE)
  api.submitTask.mockResolvedValue({ submission_id: 'new', status: 'received', duplicate: false })
  api.billingOutlook.mockResolvedValue({
    reviews_left: null,
    warning: null,
    expiring_soon: null,
    paid_by: 'self',
  })
  usePortalSession.getState().setSession({
    token: 'jwt',
    tenantId: T,
    studentId: '019edaa5-1111-7000-8000-000000000001',
    displayName: 'Олена',
  })
})
afterEach(() => {
  window.innerWidth = widthBefore
})

describe('the task takes no works yet', () => {
  it.each(['task', 'project'])('%s: the words are in place of the form', async (task_type) => {
    doors(false, { task_type })
    await openStep()
    expect(words()).toHaveLength(1)
    expect(field()).toBeNull()
    expect(comment()).toBeNull()
    expect(screen.queryByRole('button', { name: 'Надіслати на перевірку' })).toBeNull()
    // The price of what cannot be sent is not asked for.
    expect(api.estimateTask).not.toHaveBeenCalled()
    expect(screen.queryByText(/юніт/)).toBeNull()
  })

  it('the text, the attempts and their reviews are as always', async () => {
    api.submissions.mockResolvedValue([ATTEMPT])
    doors(false, {
      overlay: {
        presentation: ATTEMPT.presentation,
        last: { score: 85, verdict: ATTEMPT.verdict },
        best: { score: 85, verdict: ATTEMPT.verdict },
      },
    })
    await openStep()
    expect(await screen.findByText('Рецензія на a1')).toBeVisible()
    expect(screen.getByText('a1.py', { selector: 'li *' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Текст завдання' }))
    expect(screen.getByText('Відкрити / Завантажити')).toBeVisible()
    expect(words()).toHaveLength(1)
  })

  it('on a phone: on the tab to submit', async () => {
    doors(false)
    await openStep(390)
    expect(screen.getByText('Відкрити / Завантажити')).toBeVisible()
    expect(words()[0]).not.toBeVisible()
    fireEvent.click(screen.getByRole('tab', { name: 'Здати' }))
    expect(words()[0]).toBeVisible()
  })

  it.each([
    ['the task takes works', true],
    ['an older server, which does not say', undefined],
  ])('%s: the form, as it was', async (_, accepts) => {
    doors(accepts)
    await openStep()
    expect(words()).toHaveLength(0)
    expect(field()).toBeInTheDocument()
  })

  it.each([
    ['in the form of the portal', { test_form: true }],
    ['with a file', { test_form: false }],
  ])('a test answered %s is not concerned', async (_, more) => {
    api.testStructure.mockResolvedValue({ version: 'v1', accepting_answers: true, questions: [] })
    doors(false, { task_type: 'test', ...more })
    await openStep()
    expect(words()).toHaveLength(0)
  })
})

describe('the doors close while the student prepares the work', () => {
  it('the work is refused: the words by the form, everything stays, the course is read again', async () => {
    doors(true)
    await openStep()
    await begin()
    const read = courseRead()
    api.submitTask.mockRejectedValue(shut())
    doors(false)
    fireEvent.click(send())
    await settle()
    expect(words()).toHaveLength(1)
    expect(words()[0]).toBeVisible()
    expectKept()
    expect(courseRead()).toBe(read + 1)
    expect(screen.queryByText(/сталася помилка/)).toBeNull()
    expect(screen.queryByText(SENT)).toBeNull()

    // Later, without loading the page again: first the price, then the work.
    api.submitTask.mockResolvedValue({ submission_id: 'new', status: 'received', duplicate: false })
    doors(true)
    fireEvent.click(send())
    await settle()
    expect(words()).toHaveLength(0)
    expect(screen.getByText(/коштує приблизно 5 юнітів/)).toBeVisible()
    expectKept()
    expect(api.submitTask).toHaveBeenCalledTimes(1)
    fireEvent.click(send())
    await settle()
    expect(api.submitTask).toHaveBeenCalledTimes(2)
    const sent = api.submitTask.mock.calls[1]![1] as FormData
    expect([(sent.get('file') as File).name, sent.get('student_note'), sent.get('response_language')])
      .toEqual(['main.py', 'Чи добре?', 'eng'])
    expect(screen.getByText(SENT)).toBeVisible()
    expect(words()).toHaveLength(0)
  })

  it('refused, and pressed again: the words are there once; the course is asked, and no work is sent', async () => {
    doors(true)
    await openStep()
    await begin()
    api.submitTask.mockRejectedValue(shut())
    doors(false)
    fireEvent.click(send())
    await settle()
    const read = courseRead()
    fireEvent.click(send())
    await settle()
    expect(words()).toHaveLength(1)
    expectKept()
    expect(courseRead()).toBe(read + 1)
    expect(api.submitTask).toHaveBeenCalledTimes(1)
  })

  it('on a phone the words are brought to the student, who may be on another tab', async () => {
    doors(true)
    await openStep(390)
    fireEvent.click(screen.getByRole('tab', { name: 'Здати' }))
    await begin()
    let refuse!: (err: unknown) => void
    api.submitTask.mockReturnValue(new Promise((_, reject) => (refuse = reject)))
    fireEvent.click(send())
    fireEvent.click(screen.getByRole('tab', { name: 'Завдання' }))
    doors(false)
    await act(async () => refuse(shut()))
    expect(words()[0]).toBeVisible()
    expectKept()
  })

  it('the price is refused: the same, and nothing about a price', async () => {
    doors(true)
    await openStep()
    api.estimateTask.mockRejectedValue(shut())
    doors(false)
    const read = courseRead()
    await begin()
    expect(words()).toHaveLength(1)
    expectKept()
    expect(courseRead()).toBeGreaterThan(read)
    expect(screen.queryByText('Точну вартість зараз порахувати не вдалося.')).toBeNull()
    expect(screen.queryByText('Рахуємо орієнтовну вартість…')).toBeNull()
  })

  it('refused on opening, with nothing begun: the words are in place of the form', async () => {
    api.estimateTask.mockRejectedValue(shut())
    api.courseMaterials
      .mockResolvedValueOnce(treeWith({ accepts_submissions: true }))
      .mockResolvedValue(treeWith({ accepts_submissions: false }))
    await openStep()
    await settle()
    expect(words()).toHaveLength(1)
    expect(field()).toBeNull()
    expect(courseRead()).toBe(2)
  })

  it('the course cannot be read again: nothing is said of that, the words are there', async () => {
    doors(true)
    await openStep()
    await begin()
    api.submitTask.mockRejectedValue(shut())
    api.courseMaterials.mockRejectedValue(new TypeError('network'))
    fireEvent.click(send())
    await settle()
    expect(words()).toHaveLength(1)
    expectKept()
    expect(screen.queryByText(/Не вдалося завантажити/)).toBeNull()
  })

  it('words that answer no press do not move the page', async () => {
    doors(true)
    await openStep()
    fireEvent.change(comment()!, { target: { value: 'Чи добре?' } })
    // Below the screen: words that asked to be seen would bring the page to them.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, window.innerHeight + 500, 100, 100),
    )
    vi.mocked(Element.prototype.scrollIntoView).mockClear()
    api.estimateTask.mockRejectedValue(shut())
    doors(false)
    fireEvent.change(language(), { target: { value: 'eng' } })
    await settle()
    expect(words()).toHaveLength(1)
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()
    api.submitTask.mockRejectedValue(shut())
    fireEvent.change(field()!, { target: { files: [new File(['x'], 'main.py')] } })
    await settle()
    fireEvent.click(send())
    await settle()
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
    vi.restoreAllMocks()
  })

  it('the comment taken back to nothing does not take the form from under the student', async () => {
    doors(true)
    await openStep()
    fireEvent.change(comment()!, { target: { value: 'Чи' } })
    doors(false)
    await news()
    expect(words()).toHaveLength(1)
    expect(comment()).toHaveValue('Чи')
    fireEvent.change(comment()!, { target: { value: '' } })
    expect(comment()).toBeInTheDocument()
  })

  it('a work just accepted keeps its word', async () => {
    doors(true)
    await openStep()
    await begin()
    doors(false)
    fireEvent.click(send())
    await settle()
    expect(screen.getByText(SENT)).toBeVisible()
  })
})

describe('the doors close while other words are on screen', () => {
  const dearer = new PortalApiError(409, 'x', {
    detail: { code: 'price_changed', details: { price_units: 9, available_units: 20 } },
  })
  const GREW = /ціна перевірки змінилася/
  const READY = 'Результат готовий.'
  const WAITED: PortalSubmissionListItem = {
    ...ATTEMPT,
    presentation: { state: 'in_progress', reason_code: null },
    score: null,
    verdict: null,
  }
  const priceSent = (call: number) =>
    (api.submitTask.mock.calls[call]![1] as FormData).get('shown_price_units')
  /** The student is back at the tab: what is awaited is asked for at once. */
  async function lookAgain() {
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
    await settle()
  }
  /** The work is refused, its price having grown since. */
  async function refusedForPrice() {
    await begin()
    api.submitTask.mockRejectedValue(dearer)
    fireEvent.click(send())
    await settle()
    expect(screen.getByText(GREW)).toBeVisible()
    expect(priceSent(0)).toBe('5')
  }

  it('"the price has changed": the words about the doors in its place, and nothing about a price', async () => {
    doors(true)
    await openStep()
    await refusedForPrice()
    doors(false)
    await act(async () => rereadCourse('r', true))
    expect(words()).toHaveLength(1)
    expect(screen.queryByText(GREW)).toBeNull()
    expect(screen.queryByText(/юніт/)).toBeNull()
    expect(screen.queryByText('Рахуємо орієнтовну вартість…')).toBeNull()
    expectKept()
  })

  it('told by the price asked for quietly: the same', async () => {
    api.submissions.mockResolvedValue([WAITED])
    doors(true)
    await openStep()
    await refusedForPrice()
    const read = courseRead()
    api.estimateTask.mockRejectedValue(shut())
    doors(false)
    api.submissions.mockResolvedValue([ATTEMPT])
    await lookAgain()
    expect(screen.getByText(READY, { selector: 'section p' })).toBeVisible()
    expect(words()).toHaveLength(1)
    expect(screen.queryByText(GREW)).toBeNull()
    expect(screen.queryByText(/юніт/)).toBeNull()
    expect(courseRead()).toBeGreaterThan(read)
    expectKept()
  })

  it('told by the price alone, the course not read: the price does not stand', async () => {
    api.submissions.mockResolvedValue([WAITED])
    doors(true)
    await openStep()
    await begin()
    api.courseMaterials.mockRejectedValue(new TypeError('network'))
    api.estimateTask.mockRejectedValue(shut())
    api.submissions.mockResolvedValue([ATTEMPT])
    await lookAgain()
    expect(words()).toHaveLength(1)
    expect(screen.queryByText(/юніт/)).toBeNull()
    expectKept()
  })

  it('"the result is ready": the words about the doors take the place of the form and of "sent"', async () => {
    doors(true)
    await openStep()
    await begin()
    api.submitTask.mockResolvedValue({ submission_id: 'a1', status: 'received', duplicate: false })
    api.submissions.mockResolvedValue([WAITED])
    fireEvent.click(send())
    await settle()
    expect(screen.getByText(SENT)).toBeVisible()
    doors(false)
    api.submissions.mockResolvedValue([ATTEMPT])
    await lookAgain()
    expect(screen.getByText(READY, { selector: 'section p' })).toBeVisible()
    expect(words()).toHaveLength(1)
    expect(screen.queryByText(SENT)).toBeNull()
  })

  it.each([
    ['accepted', { submission_id: 'new', status: 'received', duplicate: false }, SENT],
    ['sent before', { submission_id: 'a', status: 'completed', duplicate: true }, 'Цю роботу ви вже здавали, тож нової спроби ми не створювали.'],
  ])('a work just %s: its word alone, though the price is refused', async (_, answer, said) => {
    doors(true)
    await openStep()
    await begin()
    api.submitTask.mockResolvedValue(answer)
    api.estimateTask.mockRejectedValue(shut())
    doors(false)
    fireEvent.click(send())
    await settle()
    await act(async () => rereadCourse('r', true))
    expect(screen.getByText(said)).toBeVisible()
    expect(words()).toHaveLength(0)
  })

  it('any other refusal: the words about the doors in its place', async () => {
    doors(true)
    await openStep()
    await begin()
    api.submitTask.mockRejectedValue(new PortalApiError(500, 'x', null))
    fireEvent.click(send())
    await settle()
    expect(screen.getByText(/сталася помилка/)).toBeVisible()
    doors(false)
    await act(async () => rereadCourse('r', true))
    expect(words()).toHaveLength(1)
    expect(screen.queryByText(/сталася помилка/)).toBeNull()
  })

  it.each([
    ['a file it does not take', new PortalApiError(422, 'x', { detail: { code: 'size_limit' } })],
    ['it is out of order', new PortalApiError(500, 'x', null)],
    ['it is not there', new TypeError('Failed to fetch')],
  ])('closed while the work is on its way, and refused since, %s: that alone is said', async (_, err) => {
    doors(true)
    await openStep()
    await begin()
    let refuse!: (err: unknown) => void
    api.submitTask.mockReturnValue(new Promise((_, reject) => (refuse = reject)))
    fireEvent.click(send())
    await settle()
    doors(false)
    await act(async () => rereadCourse('r', true))
    expect(words()).toHaveLength(0)
    await act(async () => refuse(err))
    expect(screen.getByText(submitErrorMessage('uk', err))).toBeVisible()
    expect(words()).toHaveLength(0)
    expectKept()
    // The next work is another matter.
    fireEvent.change(field()!, { target: { files: [new File(['y'], 'more.py')] } })
    await settle()
    expect(words()).toHaveLength(1)
  })

  describe('open by now, and the page does not know: no work goes without its price', () => {
    it.each([
      ['closed by the course', async () => {
        doors(false)
        await act(async () => rereadCourse('r', true))
      }],
      ['closed by the price alone', async () => {
        api.courseMaterials.mockRejectedValue(new TypeError('network'))
        api.estimateTask.mockRejectedValue(shut())
        fireEvent.change(language(), { target: { value: 'ukr' } })
        fireEvent.change(language(), { target: { value: 'eng' } })
        await settle()
      }],
    ])('%s: a press shows it, and the next one sends the work with it', async (_, close) => {
      doors(true)
      await openStep()
      await begin()
      await close()
      expect(words()).toHaveLength(1)
      expect(screen.queryByText(/юніт/)).toBeNull()
      doors(true)
      api.estimateTask.mockResolvedValue({ ...PRICE, price_units: 9 })
      fireEvent.click(send())
      await settle()
      expect(api.submitTask).not.toHaveBeenCalled()
      expect(words()).toHaveLength(0)
      expect(screen.getByText(/коштує приблизно 9 юнітів/)).toBeVisible()
      expectKept()
      fireEvent.click(send())
      await settle()
      expect(api.submitTask).toHaveBeenCalledTimes(1)
      expect(priceSent(0)).toBe('9')
    })
  })

  it('told by the price alone, and the doors open again: the words go with the price, once the tab is back in view', async () => {
    doors(true)
    await openStep()
    api.courseMaterials.mockRejectedValue(new TypeError('network'))
    api.estimateTask.mockRejectedValue(shut())
    await begin()
    expect(words()).toHaveLength(1)
    api.estimateTask.mockResolvedValue(PRICE)
    await lookAgain()
    expect(words()).toHaveLength(0)
    expect(screen.getByText(/коштує приблизно 5 юнітів/)).toBeInTheDocument()
    expectKept()
  })

  it('closed, with a work begun: another file has no price asked for, and is not sent', async () => {
    doors(true)
    await openStep()
    await begin()
    doors(false)
    await act(async () => rereadCourse('r', true))
    expect(words()).toHaveLength(1)
    const before = api.estimateTask.mock.calls.length
    fireEvent.change(field()!, { target: { files: [new File(['y'], 'more.py')] } })
    await settle()
    await news()
    expect(api.estimateTask).toHaveBeenCalledTimes(before)
    expect(screen.queryByText(/юніт/)).toBeNull()
    fireEvent.click(send())
    await settle()
    expect(api.submitTask).not.toHaveBeenCalled()
    expect(words()).toHaveLength(1)
    expect(api.estimateTask).toHaveBeenCalledTimes(before)
  })
})

describe('the doors open', () => {
  it.each([
    ['with the result of another attempt, which comes by itself', async () => {
      api.submissions.mockResolvedValue([ATTEMPT])
      await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
    }],
    ['with the server, which was away', async () => {
      // It has answered before, so the page stays while it is away.
      act(() => useServiceStatus.getState().recover())
      act(() => useServiceStatus.getState().report('unreachable'))
      act(() => useServiceStatus.getState().recover())
      await act(async () => void (await new Promise((done) => setTimeout(done, 1100))))
    }],
  ])('%s: the work begun stays, its price is said and named', async (_, happens) => {
    api.submissions.mockResolvedValue([
      { ...ATTEMPT, presentation: { state: 'in_progress', reason_code: null }, score: null, verdict: null },
    ])
    doors(true)
    await openStep()
    await begin()
    api.submitTask.mockRejectedValue(shut())
    doors(false)
    fireEvent.click(send())
    await settle()
    expect(words()).toHaveLength(1)
    expect(screen.queryByText(/юніт/)).toBeNull()
    doors(true)
    await happens()
    await settle()
    expect(words()).toHaveLength(0)
    expectKept()
    expect(screen.getByText(/коштує приблизно 5 юнітів/)).toBeInTheDocument()
    fireEvent.click(send())
    await settle()
    const sent = api.submitTask.mock.calls[1]![1] as FormData
    expect(sent.get('shown_price_units')).toBe('5')
  })

  it('in place of the words the form comes by itself, with the comment begun before', async () => {
    sessionStorage.setItem(
      'cs_portal_drafts',
      JSON.stringify({
        student: '019edaa5-1111-7000-8000-000000000001',
        tasks: { h1: { note: 'Чи добре?', language: 'eng' } },
      }),
    )
    api.submissions.mockResolvedValue([
      { ...ATTEMPT, presentation: { state: 'in_progress', reason_code: null }, score: null, verdict: null },
    ])
    doors(false)
    await openStep()
    expect(field()).toBeNull()
    expect(api.estimateTask).not.toHaveBeenCalled()
    doors(true)
    api.submissions.mockResolvedValue([ATTEMPT])
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
    await settle()
    expect(words()).toHaveLength(0)
    expect(field()).toBeInTheDocument()
    expect(comment()).toHaveValue('Чи добре?')
    expect(language()).toHaveValue('eng')
  })

  it('with the next reading of the course: the form, and the comment begun', async () => {
    sessionStorage.setItem(
      'cs_portal_drafts',
      JSON.stringify({
        student: '019edaa5-1111-7000-8000-000000000001',
        tasks: { h1: { note: 'Чи добре?', language: 'eng' } },
      }),
    )
    doors(false)
    await openStep()
    expect(field()).toBeNull()
    doors(true)
    await news()
    expect(words()).toHaveLength(0)
    expect(field()).toBeInTheDocument()
    expect(comment()).toHaveValue('Чи добре?')
    expect(language()).toHaveValue('eng')
    expect(api.estimateTask).toHaveBeenCalled()
  })

  it.each([
    ['the work was refused', api.submitTask],
    ['the price was refused', api.estimateTask],
  ])('%s: the words go, the work stays, its price is said', async (_, refusing) => {
    doors(true)
    await openStep()
    refusing.mockRejectedValue(shut())
    doors(false)
    await begin()
    if (refusing === api.submitTask) fireEvent.click(send())
    await settle()
    expect(words()).toHaveLength(1)
    api.estimateTask.mockResolvedValue(PRICE)
    doors(true)
    await act(async () => rereadCourse('r', true))
    expect(words()).toHaveLength(0)
    expectKept()
    expect(screen.getByText(/коштує приблизно 5 юнітів/)).toBeInTheDocument()
  })

  it('after a reload: the words while they are shut, then the form with the comment', async () => {
    doors(true)
    await openStep()
    await begin()
    api.submitTask.mockRejectedValue(shut())
    doors(false)
    fireEvent.click(send())
    await settle()
    await reload()
    expect(words()).toHaveLength(1)
    expect(field()).toBeNull()
    doors(true)
    await reload()
    expect(words()).toHaveLength(0)
    expect(comment()).toHaveValue('Чи добре?')
    expect(language()).toHaveValue('eng')
  })
})

it('in English', async () => {
  usePortalLanguage.setState({ language: 'en', picked: false, syncedToken: null })
  api.me.mockResolvedValue({ interface_language: 'eng' })
  doors(false)
  await openStep()
  expect(screen.getByText(WORDS.en)).toBeVisible()
})
