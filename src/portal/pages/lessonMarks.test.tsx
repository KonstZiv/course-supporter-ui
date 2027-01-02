import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import type {
  PortalMaterialItem,
  PortalMaterialTreeNode,
  PortalPresentationState,
  PortalSubmissionListItem,
  PortalSubmissionOverlay,
} from '../types'

// What is done of a lesson and what each of its steps is for, as the student sees
// it: beside the step, in the list a phone opens and on the course page. Through
// the real router; the requests are mocked.

const api = vi.hoisted(() => ({
  me: vi.fn(),
  courseMaterials: vi.fn(),
  material: vi.fn(),
  submissions: vi.fn(),
  submitTask: vi.fn(),
  submitTest: vi.fn(),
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

import { PortalApp } from '../App'
import { PortalApiError } from '../api/portalClient'
import { resetPortalLanguages } from '../languages'
import { usePortalSession } from '../stores/session'

const T = '019eda80-67ea-7060-b4c4-9dc85761690e'
const COURSE = `/${T}/courses/r`
const LESSON = `${COURSE}/lessons`

type More = Partial<PortalMaterialItem>

const material = (id: string, more: More = {}): PortalMaterialItem => ({
  id,
  kind: 'material',
  label: `Назва ${id}`,
  source_type: 'video',
  order: 0,
  task_type: null,
  base: null,
  overlay: null,
  test_form: false,
  purpose: null,
  opened: false,
  ...more,
})
const read = (id: string, more: More = {}) => material(id, { opened: true, ...more })

const NOTHING_SENT: PortalSubmissionOverlay = { presentation: null, last: null, best: null }
const attempt = (score: number, passed: boolean) => ({
  score,
  verdict: { passed, correctness: 'partially_correct' },
})
/** Attempts reviewed: the best by its score and the last one. */
const reviewed = (best: [number, boolean], last = best): PortalSubmissionOverlay => ({
  presentation: { state: 'reviewed', reason_code: null },
  best: attempt(...best),
  last: attempt(...last),
})
const task = (id: string, task_type: string, more: More = {}) =>
  material(id, { kind: 'task', task_type, source_type: 'text', overlay: NOTHING_SENT, ...more })
const test_ = (id: string, more: More = {}) =>
  task(id, 'test', { test_form: true, pass_threshold: 80, ...more })

const section = (id: string, documents: PortalMaterialItem[], children: PortalMaterialTreeNode[] = []) =>
  ({ id, title: `Заняття ${id}`, order: 0, default_language: null, documents, children })
const course = (...children: PortalMaterialTreeNode[]): PortalMaterialTreeNode => ({
  ...section('r', [], children),
  title: 'Python Starter',
  default_language: 'ukr',
})
/** A course of one lesson. */
const given = (...documents: PortalMaterialItem[]) =>
  api.courseMaterials.mockResolvedValue(course(section('n1', documents)))

const VIDEO = { kind: 'file' as const, url: 'https://example.com/lesson.mp4', slide_urls: null }

async function openAt(address: string) {
  const router = createMemoryRouter([{ path: '*', element: <PortalApp /> }], {
    initialEntries: [address],
  })
  render(<RouterProvider router={router} />)
  await screen.findByRole('heading', { level: 1 })
  await act(async () => {})
  return router
}
const openStep = (id: string, lesson = 'n1') => openAt(`${LESSON}/${lesson}/${id}`)

const stepList = () => screen.getByRole('navigation', { name: 'Кроки заняття' })
const step = (id: string) => within(stepList()).getByRole('link', { name: new RegExp(`Назва ${id}\\b`) })
/** The number of a step, in its circle. */
const circle = (id: string) => within(step(id)).getByText(/^\d+$/)
const ticks = (el: Element) => el.querySelectorAll('svg.lucide-check').length
const COUNTER = /^(Пройдено \d|Заняття пройдено)/
/** The words of the counter and how far its bar is. */
const counter = (within_: HTMLElement = document.body) => {
  const words = within(within_).queryByText(COUNTER)
  const bar = words?.nextElementSibling?.firstElementChild as HTMLElement | undefined
  return words && [words.textContent, bar?.style.width]
}

HTMLDialogElement.prototype.showModal = function () {
  this.open = true
}
HTMLDialogElement.prototype.close = function () {
  this.open = false
  this.dispatchEvent(new Event('close'))
}

const scrollTo = vi.fn()

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  scrollTo.mockReset()
  window.scrollTo = scrollTo as typeof window.scrollTo
  Element.prototype.scrollIntoView = vi.fn()
  for (const mock of Object.values(api)) mock.mockReset()
  api.me.mockResolvedValue({ interface_language: null })
  api.material.mockResolvedValue(VIDEO)
  api.submissions.mockResolvedValue([])
  api.languages.mockResolvedValue({ items: [], total: 0 })
  api.submissionPolicy.mockResolvedValue({ policies: {} })
  api.testStructure.mockResolvedValue({ version: 'v1', accepting_answers: true, questions: [] })
  api.estimateTask.mockResolvedValue({
    price_units: 0,
    available_units: 0,
    enough: true,
    missing_units: 0,
    charging_enabled: false,
    basis: 'typical',
    paid_by: 'self',
  })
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

describe('how much of a lesson is done', () => {
  it('a material opened, a test and homework passed; the number of a step is as it was', async () => {
    given(
      read('m1'),
      material('m2'),
      test_('t1', { overlay: reviewed([100, true]) }),
      task('h1', 'task', { overlay: reviewed([22, false]) }),
    )
    await openStep('m1')
    expect(counter()).toEqual(['Пройдено 2 з 4 кроків', '50%'])
    expect(screen.getByText('Крок 1 з 4. Навчальне відео')).toBeInTheDocument()
  })

  it('nothing done yet; one step only', async () => {
    given(task('h1', 'task'))
    await openStep('h1')
    expect(counter()).toEqual(['Пройдено 0 з 1 кроку', '0%'])
  })

  // A required criterion not met holds back a higher score.
  it.each([
    ['the best attempt is the one passed', reviewed([100, true], [40, false])],
    ['the best is held back, the last has passed', reviewed([90, false], [80, true])],
    [
      'passed, and a new attempt is under review',
      {
        presentation: { state: 'in_progress' as const, reason_code: null },
        best: attempt(100, true),
        last: { score: null, verdict: null },
      },
    ],
  ])('homework: %s', async (_, overlay) => {
    given(material('m1'), task('h1', 'task', { overlay }))
    await openStep('m1')
    expect(counter()).toEqual(['Пройдено 1 з 2 кроків', '50%'])
    expect(circle('h1')).toHaveClass('bg-forest')
    expect(ticks(step('h1'))).toBe(1)
  })

  it('optional steps and the files of a task are not counted, and the words say so', async () => {
    given(
      read('m1'),
      material('m2'),
      task('x1', 'task', { purpose: 'extra_homework', overlay: reviewed([90, true]) }),
      read('f1', { purpose: 'task_data', source_type: 'code' }),
    )
    await openStep('m1')
    expect(counter()).toEqual(["Пройдено 1 з 2 обов'язкових кроків", '50%'])
    // Each has a mark of its own all the same.
    expect(step('x1')).toHaveTextContent('90/100 · зараховано')
    expect(step('f1')).toHaveTextContent('відкрито')
  })

  it('all that is required is done: the lesson is, whatever is left of the rest', async () => {
    given(read('m1'), task('x1', 'task', { purpose: 'extra_homework' }))
    await openStep('m1')
    expect(counter()).toEqual(['Заняття пройдено, вітаємо!', '100%'])
    expect(step('x1')).toHaveTextContent('Не здано')
  })

  it('a lesson of optional steps only has nothing to count', async () => {
    given(read('f1', { purpose: 'task_data' }), task('x1', 'task', { purpose: 'extra_homework' }))
    await openStep('f1')
    expect(counter()).toBeNull()
  })

  describe('several projects: one of them is to be done', () => {
    const projects = (...overlays: PortalSubmissionOverlay[]) =>
      overlays.map((overlay, i) => task(`p${i + 1}`, 'project', { overlay }))

    it('none submitted: one step to go, each says it is not submitted', async () => {
      given(read('m1'), ...projects(NOTHING_SENT, NOTHING_SENT, NOTHING_SENT))
      await openStep('m1')
      expect(counter()).toEqual(["Пройдено 1 з 2 обов'язкових кроків", '50%'])
      expect(within(stepList()).getAllByText('Не здано')).toHaveLength(3)
    })

    it('one submitted: the others are not owed, though it has not passed', async () => {
      given(read('m1'), ...projects(NOTHING_SENT, reviewed([40, false]), NOTHING_SENT))
      await openStep('m1')
      expect(counter()).toEqual(["Пройдено 1 з 2 обов'язкових кроків", '50%'])
      expect(within(stepList()).queryByText('Не здано')).toBeNull()
      expect(step('p2')).toHaveTextContent('40/100 · не зараховано')
    })

    it.each<[PortalPresentationState, PortalSubmissionOverlay['best'], number]>([
      // Not taken for review: the lesson has no project done yet.
      ['not_opened', null, 2],
      ['not_an_attempt', null, 2],
      ['awaiting_funds', null, 0],
      ['in_progress', null, 0],
      // An attempt before it has been reviewed.
      ['not_opened', attempt(40, false), 0],
    ])('one sent and now %s, the best %j: %i others are owed', async (state, best, owed) => {
      const sent = { presentation: { state, reason_code: null }, last: null, best }
      given(read('m1'), ...projects(NOTHING_SENT, sent, NOTHING_SENT))
      await openStep('m1')
      expect(within(stepList()).queryAllByText('Не здано')).toHaveLength(owed)
    })

    it('one more, for those who wish, is not one of them', async () => {
      given(
        read('m1'),
        ...projects(NOTHING_SENT, reviewed([95, true])),
        task('p9', 'project', { purpose: 'extra_homework' }),
      )
      await openStep('m1')
      expect(within(step('p1')).queryByText('Не здано')).toBeNull()
      expect(within(step('p9')).getByText('Не здано')).toBeInTheDocument()
    })

    it('one passed: the lesson is done, and only that one is marked', async () => {
      given(read('m1'), ...projects(NOTHING_SENT, reviewed([95, true]), reviewed([40, false])))
      await openStep('m1')
      expect(counter()).toEqual(['Заняття пройдено, вітаємо!', '100%'])
      expect(circle('p2')).toHaveClass('bg-forest')
      expect(circle('p1')).not.toHaveClass('bg-forest')
      expect(within(stepList()).queryByText('Не здано')).toBeNull()
    })

    it('homework beside them is owed as before', async () => {
      given(task('h1', 'task'), ...projects(reviewed([95, true]), NOTHING_SENT))
      await openStep('h1')
      expect(step('h1')).toHaveTextContent('Не здано')
      expect(step('p2')).not.toHaveTextContent('Не здано')
    })
  })

  it('a nested section is counted with its lesson', async () => {
    api.courseMaterials.mockResolvedValue(
      course(section('n1', [read('m1')], [section('n1a', [read('m2'), material('m3')])])),
    )
    await openStep('m1')
    expect(counter()).toEqual(['Пройдено 2 з 3 кроків', `${(2 / 3) * 100}%`])
  })

  it('on a phone stands at the top of the list of steps', async () => {
    given(read('m1'), material('m2'))
    await openStep('m1')
    fireEvent.click(screen.getByRole('button', { name: 'Усі 2 кроки заняття' }))
    const list = await screen.findByRole('dialog', { name: 'Кроки заняття' })
    expect(counter(list)).toEqual(['Пройдено 1 з 2 кроків', '50%'])
    const [first] = within(list).getAllByRole('link')
    expect(
      within(list).getByText(COUNTER).compareDocumentPosition(first!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('on the course page stands under the name of every lesson; its materials are marked too', async () => {
    api.courseMaterials.mockResolvedValue(
      course(
        section('n1', [read('m1'), material('m2')]),
        section('n2', [read('m3')]),
        section('n3', [task('p1', 'project', { overlay: reviewed([50, false]) }), task('p2', 'project')]),
        section('n4', []),
      ),
    )
    await openAt(COURSE)
    expect(screen.getAllByText(COUNTER).map((el) => el.textContent)).toEqual([
      'Пройдено 1 з 2 кроків',
      'Заняття пройдено, вітаємо!',
      "Пройдено 0 з 1 обов'язкового кроку",
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Заняття n1 2 кроки' }))
    expect(screen.getByRole('link', { name: /Назва m1/ })).toHaveTextContent('відкрито')
    expect(screen.getByRole('link', { name: /Назва m2/ })).not.toHaveTextContent('відкрито')
    fireEvent.click(screen.getByRole('button', { name: 'Заняття n3 2 кроки' }))
    expect(screen.queryByText('Не здано')).toBeNull()
  })

  it('a server that does not say what was opened: no counter and no such mark', async () => {
    given(
      material('m1', { opened: undefined }),
      test_('t1', { opened: undefined, overlay: reviewed([100, true]) }),
    )
    await openStep('m1')
    expect(counter()).toBeNull()
    expect(step('m1')).not.toHaveTextContent('відкрито')
    expect(step('t1')).toHaveTextContent('100/100 · складено')
    await openAt(COURSE)
    expect(counter()).toBeNull()
  })
})

describe('the mark of a step', () => {
  it('a material: a green circle with its number, a tick and the word', async () => {
    given(material('m1'), read('m2'), material('m3'))
    await openStep('m1')
    expect(step('m2')).toHaveTextContent('відкрито')
    expect(ticks(step('m2'))).toBe(1)
    expect(circle('m2')).toHaveTextContent('2')
    expect(circle('m2')).toHaveClass('bg-forest')
    for (const id of ['m1', 'm3']) {
      expect(step(id)).not.toHaveTextContent('відкрито')
      expect(ticks(step(id))).toBe(0)
      expect(circle(id)).not.toHaveClass('bg-forest')
    }
  })

  it('the step now open has its mark too', async () => {
    given(read('m1'), material('m2'))
    await openStep('m1')
    expect(step('m1')).toHaveAttribute('aria-current', 'step')
    expect(step('m1')).toHaveTextContent('відкрито')
    expect(ticks(step('m1'))).toBe(1)
    expect(circle('m1')).toHaveTextContent('1')
  })

  it.each<[string, PortalMaterialItem, string, number]>([
    ['a test passed', test_('s1', { overlay: reviewed([90, true]) }), '90/100 · складено', 1],
    ['a test not passed', test_('s1', { overlay: reviewed([20, false]) }), '20/100 · не складено', 0],
    ['homework passed', task('s1', 'task', { overlay: reviewed([90, true]) }), '90/100 · зараховано', 1],
    [
      'homework whose best score is held back, passed since',
      task('s1', 'task', { overlay: reviewed([90, false], [80, true]) }),
      '80/100 · зараховано',
      1,
    ],
    ['homework not passed', task('s1', 'task', { overlay: reviewed([90, false]) }), '90/100 · не зараховано', 0],
    ['homework not submitted', task('s1', 'task'), 'Не здано', 0],
  ])('%s', async (_, item, words, count) => {
    given(material('m1'), item)
    await openStep('m1')
    expect(within(step('s1')).getByText(words)).toBeInTheDocument()
    expect(ticks(step('s1'))).toBe(count)
  })

  it('a test without a pass mark: the score and the tick; only a screen reader is told it is done', async () => {
    given(material('m1'), test_('t1', { pass_threshold: null, overlay: reviewed([40, true]) }))
    await openStep('m1')
    expect(within(step('t1')).getByText('40/100')).toBeInTheDocument()
    expect(ticks(step('t1'))).toBe(1)
    expect(step('t1')).not.toHaveTextContent(/складено|зараховано/)
    expect(within(step('t1')).getByText('пройдено')).toHaveClass('sr-only')
    expect(step('t1')).toHaveTextContent('40/100 пройдено')
    expect(counter()).toEqual(['Пройдено 1 з 2 кроків', '50%'])
  })
})

describe('what a step is for', () => {
  it.each<[string, PortalMaterialItem, string]>([
    ['lecture_video', material('s1'), 'Навчальне відео'],
    ['short_test', test_('s1'), 'Короткий тест'],
    ['slides', material('s1', { source_type: 'presentation' }), 'Презентація'],
    ['notes', material('s1', { source_type: 'presentation' }), 'Конспект'],
    ['lesson_test', test_('s1'), 'Тест до заняття'],
    ['homework', task('s1', 'task'), "Домашнє завдання, обов'язкове"],
    ['homework', task('s1', 'project'), 'Проєкт'],
    ['extra_homework', task('s1', 'task'), 'Додаткове завдання, за бажанням'],
    ['extra_homework', task('s1', 'project'), 'Додаткове завдання, за бажанням'],
    ['task_data', material('s1', { source_type: 'code' }), 'Файл до завдання'],
    ['a code of a later server', task('s1', 'project'), 'Проєкт'],
    // A name every object has is not a purpose.
    ['constructor', material('s1', { source_type: 'text' }), 'Текст'],
  ])('the author said %s', async (purpose, item, words) => {
    given(material('m1'), { ...item, purpose })
    await openStep('m1')
    expect(within(step('s1')).getByText(words)).toBeInTheDocument()
  })

  it.each<[string, More, string]>([
    ['a video', { duration_sec: 725 }, 'Навчальне відео, 12 хв'],
    ['a video, rounded up', { duration_sec: 750 }, 'Навчальне відео, 13 хв'],
    ['shorter than a minute', { duration_sec: 14 }, 'Навчальне відео, 1 хв'],
    ['of no length', { duration_sec: 0 }, 'Навчальне відео'],
    ['one question', { kind: 'task', task_type: 'test', question_count: 1 }, 'Тест, 1 питання'],
    ['three questions', { kind: 'task', task_type: 'test', question_count: 3 }, 'Тест, 3 питання'],
    ['twelve questions', { kind: 'task', task_type: 'test', question_count: 12 }, 'Тест, 12 питань'],
    ['one slide', { source_type: 'presentation', slide_count: 1 }, 'Презентація, 1 слайд'],
    ['23 slides', { source_type: 'presentation', slide_count: 23 }, 'Презентація, 23 слайди'],
    ['five slides', { source_type: 'presentation', slide_count: 5 }, 'Презентація, 5 слайдів'],
    ['the author’s word too', { purpose: 'notes', slide_count: 5 }, 'Конспект, 5 слайдів'],
    ['the server does not know', { duration_sec: null, slide_count: null, question_count: null }, 'Навчальне відео'],
    ['a test with nothing in it yet', { kind: 'task', task_type: 'test', question_count: 0 }, 'Тест'],
    ['an older server', {}, 'Навчальне відео'],
  ])('how long it is: %s', async (_, more, words) => {
    given(material('m1', { label: 'Перший' }), material('s1', more))
    await openStep('m1')
    expect(within(step('s1')).getByText(words)).toBeInTheDocument()
  })

  it('stands by the number of the step; the way on names it without how long it is', async () => {
    given(
      material('m1', { purpose: 'lecture_video', duration_sec: 660 }),
      test_('t1', { purpose: 'short_test', question_count: 3 }),
    )
    await openStep('m1')
    expect(screen.getByText('Крок 1 з 2. Навчальне відео, 11 хв')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Далі: короткий тест' })).toBeInTheDocument()
  })

  it('a presentation called notes opens as a presentation', async () => {
    api.material.mockResolvedValue({ kind: 'slides', url: null, slide_urls: ['https://example.com/1.webp'] })
    given(material('m1', { source_type: 'presentation', purpose: 'notes' }))
    await openStep('m1')
    expect(await screen.findByRole('img')).toHaveAttribute('src', 'https://example.com/1.webp')
  })

  it('a task called a file of the task has its place to submit all the same', async () => {
    given(task('h1', 'task', { purpose: 'task_data' }))
    await openStep('h1')
    expect(screen.getByLabelText('Вибрати файли')).toBeInTheDocument()
  })

  it('the hint for a newcomer goes by what the materials are', async () => {
    given(
      material('m1', { purpose: 'lecture_video' }),
      test_('t1', { purpose: 'short_test' }),
      task('h1', 'task', { purpose: 'homework' }),
    )
    await openStep('m1')
    expect(screen.getByText(/^Проходьте кроки по порядку/)).toBeInTheDocument()
  })

  it.each<[string, PortalMaterialItem, string | null]>([
    ['a test with a pass mark', test_('s1'), 'Щоб скласти тест, потрібно набрати 80 зі 100.'],
    ['a test without one', test_('s1', { pass_threshold: null }), null],
    ['homework: its score is not the whole of it', task('s1', 'task', { pass_threshold: 60 }), null],
  ])('what it takes to pass: %s', async (_, item, words) => {
    given(material('m1'), item)
    await openStep('m1')
    const found = within(stepList()).queryByText(/^Щоб скласти тест/)
    expect(found?.textContent ?? null).toBe(words)
  })
})

describe('a material opened for the first time', () => {
  const marked = () => course(section('n1', [read('m1'), material('m2')]))

  it('the course is read again, once, and nothing on the page begins anew', async () => {
    given(material('m1'), material('m2'))
    let answer!: (tree: PortalMaterialTreeNode) => void
    api.courseMaterials
      .mockResolvedValueOnce(course(section('n1', [material('m1'), material('m2')])))
      .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    await openStep('m1')
    await waitFor(() => expect(api.courseMaterials).toHaveBeenCalledTimes(2))
    const video = document.querySelector('video')
    expect(video).not.toBeNull()
    expect(step('m1')).not.toHaveTextContent('відкрито')
    scrollTo.mockClear()
    await act(async () => answer(marked()))
    expect(step('m1')).toHaveTextContent('відкрито')
    expect(counter()).toEqual(['Пройдено 1 з 2 кроків', '50%'])
    expect(document.querySelector('video')).toBe(video)
    expect(scrollTo).not.toHaveBeenCalled()
    expect(screen.queryByText('Завантаження…')).toBeNull()
    expect(api.material.mock.calls).toEqual([['m1']])
    expect(api.courseMaterials).toHaveBeenCalledTimes(2)
  })

  it('opened before: the course is not read again', async () => {
    given(read('m1'), read('m2'))
    const router = await openStep('m1')
    await act(() => router.navigate(`${LESSON}/n1/m2`))
    await act(() => router.navigate(`${LESSON}/n1/m1`))
    await act(async () => {})
    expect(api.material).toHaveBeenCalledTimes(3)
    expect(api.courseMaterials).toHaveBeenCalledTimes(1)
  })

  it('a mark the server failed to keep is asked for once, on another visit neither', async () => {
    given(material('m1'), read('m2'))
    const router = await openStep('m1')
    await waitFor(() => expect(api.courseMaterials).toHaveBeenCalledTimes(2))
    await act(() => router.navigate(`${LESSON}/n1/m2`))
    await act(() => router.navigate(`${LESSON}/n1/m1`))
    await act(async () => {})
    expect(api.material).toHaveBeenCalledTimes(3)
    expect(api.courseMaterials).toHaveBeenCalledTimes(2)
  })

  it('the course could not be read again: the page stands as it was, without a word', async () => {
    api.courseMaterials
      .mockResolvedValueOnce(course(section('n1', [material('m1')])))
      .mockRejectedValue(new PortalApiError(503, 'x'))
    await openStep('m1')
    await waitFor(() => expect(api.courseMaterials).toHaveBeenCalledTimes(2))
    await act(async () => {})
    expect(screen.queryByText('Не вдалося завантажити матеріали курсу.')).toBeNull()
    expect(document.querySelector('video')).not.toBeNull()
  })

  it.each<[string, PortalMaterialItem, () => void]>([
    ['an older server', material('m1', { opened: undefined }), () => {}],
    ['a task, which is not marked so', task('m1', 'task'), () => {}],
    [
      'the material was not given',
      material('m1'),
      () => api.material.mockRejectedValue(new PortalApiError(404, 'x')),
    ],
  ])('%s: the course is not read again', async (_, item, arrange) => {
    arrange()
    given(item)
    await openStep('m1')
    await act(async () => {})
    expect(api.material).toHaveBeenCalledTimes(1)
    expect(api.courseMaterials).toHaveBeenCalledTimes(1)
  })
})

// The attempts are asked for on each visit and by "refresh"; the course is not.
describe('the outcome of a test is in "My attempts", and the course on screen has not got it', () => {
  const attempt_ = (
    id: string,
    state: PortalPresentationState,
    score: number | null = null,
    passed = false,
  ): PortalSubmissionListItem => ({
    id,
    status: state,
    presentation: { state, reason_code: null },
    score,
    verdict: score === null ? null : { passed, correctness: 'partially_correct' },
    created_at: '2026-12-30T10:00:00Z',
    original_filename: null,
    rejection: null,
    not_opened: [],
    recovered_encoding: null,
    attempt_no: 1,
  })
  const waiting = (id = 'a') => attempt_(id, 'in_progress')
  const passed = (id = 'a') => attempt_(id, 'reviewed', 100, true)

  /** As the server makes it of the attempts, the newest first. */
  const overlayOf = (attempts: PortalSubmissionListItem[]): PortalSubmissionOverlay => {
    const [last] = attempts
    if (last === undefined) return NOTHING_SENT
    const scored = attempts.filter((a) => a.presentation.state === 'reviewed' && a.score !== null)
    const best = scored.sort((a, b) => b.score! - a.score!)[0]
    return {
      presentation: last.presentation,
      last: { score: last.score, verdict: last.verdict },
      best: best ? { score: best.score, verdict: best.verdict } : null,
    }
  }
  const courseWith = (attempts: PortalSubmissionListItem[], more: More) =>
    course(section('n1', [read('m1'), test_('t1', { ...more, overlay: overlayOf(attempts) })]))
  /** The attempts the server has, and those the course it gives knows of. */
  const serve = (attempts: PortalSubmissionListItem[], known = attempts, more: More = {}) => {
    api.submissions.mockResolvedValue(attempts)
    api.courseMaterials.mockResolvedValue(courseWith(known, more))
  }

  /** Until every answer has come and what it leads to is asked for and has come too. */
  const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve)))
  const refreshButton = () => screen.getByRole('button', { name: 'Оновити список спроб' })
  const refresh = async () => {
    fireEvent.click(refreshButton())
    await settle()
  }
  const courseReads = () => api.courseMaterials.mock.calls.length
  const NOT_YET = ['Пройдено 1 з 2 кроків', '50%']
  const ALL = ['Заняття пройдено, вітаємо!', '100%']

  beforeEach(() => {
    resetPortalLanguages()
    api.testStructure.mockResolvedValue({
      version: 'v1',
      accepting_answers: true,
      questions: [{ number: '1', text: 'Питання', options: [{ label: 'а', text: 'так' }] }],
    })
    api.languages.mockResolvedValue({
      items: [{ code: 'eng', name_native: 'English', name_en: 'English' }],
      total: 1,
    })
    const accepted = { submission_id: 'a', status: 'received', duplicate: false }
    api.submitTest.mockResolvedValue(accepted)
    api.submitTask.mockResolvedValue(accepted)
  })

  describe.each<[string, More, () => void]>([
    [
      'a test in the form of the portal',
      { test_form: true },
      () => {
        fireEvent.click(screen.getByRole('checkbox', { name: 'а) так' }))
        fireEvent.click(screen.getByRole('button', { name: 'Надіслати відповіді' }))
      },
    ],
    [
      'a test answered with a file',
      { test_form: false },
      () => {
        fireEvent.change(screen.getByLabelText('Файл рішення'), {
          target: { files: [new File(['1. а'], 'answers.txt')] },
        })
        fireEvent.click(screen.getByRole('button', { name: 'Надіслати' }))
      },
    ],
  ])('%s', (_, more, send) => {
    const OUTCOMES: [string, PortalSubmissionListItem, string, string[]][] = [
      ['passed', passed(), '100/100 · складено', ALL],
      ['not passed', attempt_('a', 'reviewed', 40), '40/100 · не складено', NOT_YET],
      ['refused', attempt_('a', 'not_opened'), 'Не відкрито', NOT_YET],
      ['not an attempt', attempt_('a', 'not_an_attempt'), 'Не схоже на спробу', NOT_YET],
    ]
    it.each(OUTCOMES)('sent, then "refresh": %s', async (_, outcome, words, count) => {
      serve([], [], more)
      await openStep('t1')
      serve([waiting()], undefined, more)
      send()
      await settle()
      expect(step('t1')).toHaveTextContent('На перевірці')
      expect(courseReads()).toBe(2)

      serve([outcome], undefined, more)
      await refresh()
      expect(step('t1')).toHaveTextContent(words)
      expect(step('t1')).not.toHaveTextContent('На перевірці')
      expect(circle('t1').classList.contains('bg-forest')).toBe(count === ALL)
      expect(ticks(step('t1'))).toBe(count === ALL ? 1 : 0)
      expect(counter()).toEqual(count)
      expect(courseReads()).toBe(3)
    })

    it('back on the step: the first list is newer than the course', async () => {
      serve([waiting()], undefined, more)
      const router = await openStep('t1')
      await act(() => router.navigate(`${LESSON}/n1/m1`))
      serve([passed()], undefined, more)
      await act(() => router.navigate(`${LESSON}/n1/t1`))
      await settle()
      expect(step('t1')).toHaveTextContent('100/100 · складено')
      expect(counter()).toEqual(ALL)
      expect(courseReads()).toBe(2)
    })
  })

  it('the server gives the old state all the same: the course is read once for the attempt', async () => {
    serve([waiting()])
    const router = await openStep('t1')
    serve([passed()], [waiting()])
    await refresh()
    expect(courseReads()).toBe(2)
    await refresh()
    await refresh()
    await act(() => router.navigate(`${LESSON}/n1/m1`))
    await act(() => router.navigate(`${LESSON}/n1/t1`))
    await settle()
    expect(api.submissions).toHaveBeenCalledTimes(5)
    expect(courseReads()).toBe(2)
    // The next attempt is another matter.
    serve([passed('b'), passed()])
    await refresh()
    expect(courseReads()).toBe(3)
    expect(counter()).toEqual(ALL)
  })

  it('"refresh" pressed again before the course has come: it is asked for once', async () => {
    serve([waiting()])
    await openStep('t1')
    serve([passed()])
    api.courseMaterials.mockReturnValue(new Promise(() => {}))
    await refresh()
    await refresh()
    expect(courseReads()).toBe(2)
  })

  it('the course could not be read: not a word of it, and the next "refresh" tries again', async () => {
    serve([waiting()])
    await openStep('t1')
    serve([passed()])
    api.courseMaterials.mockRejectedValueOnce(new PortalApiError(503, 'x'))
    await refresh()
    expect(courseReads()).toBe(2)
    expect(screen.queryByText('Не вдалося завантажити матеріали курсу.')).toBeNull()
    expect(step('t1')).toHaveTextContent('На перевірці')
    expect(screen.getByText('100/100 · складено')).toBeInTheDocument()
    await refresh()
    expect(courseReads()).toBe(3)
    expect(step('t1')).toHaveTextContent('100/100 · складено')
    expect(counter()).toEqual(ALL)
  })

  it('nothing on the page begins anew: the scroll, the focus, the ticks, the language', async () => {
    serve([waiting()])
    await openStep('t1')
    const box = screen.getByRole<HTMLInputElement>('checkbox', { name: 'а) так' })
    const language = screen.getByLabelText<HTMLSelectElement>('Мова рецензії')
    fireEvent.click(box)
    fireEvent.change(language, { target: { value: 'eng' } })
    refreshButton().focus()
    scrollTo.mockClear()
    const scrollIntoView = vi.mocked(Element.prototype.scrollIntoView).mockClear()

    let answer!: (tree: PortalMaterialTreeNode) => void
    api.submissions.mockResolvedValue([passed()])
    api.courseMaterials.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    await refresh()
    const row = screen.getByText('100/100 · складено', { selector: 'li button *' })
    const same = () => {
      expect(screen.getByRole('checkbox', { name: 'а) так' })).toBe(box)
      expect(box).toBeChecked()
      expect(screen.getByLabelText('Мова рецензії')).toBe(language)
      expect(language).toHaveValue('eng')
      expect(refreshButton()).toHaveFocus()
      expect(screen.getByText('100/100 · складено', { selector: 'li button *' })).toBe(row)
      expect(screen.queryByText('Завантаження…')).toBeNull()
      expect(scrollTo).not.toHaveBeenCalled()
      expect(scrollIntoView).not.toHaveBeenCalled()
    }
    same()
    await act(async () => answer(courseWith([passed()], {})))
    expect(counter()).toEqual(ALL)
    same()
    expect(api.testStructure).toHaveBeenCalledTimes(1)
    expect(api.submissions).toHaveBeenCalledTimes(2)
  })

  // The server starts a review that broke, or was held for units, over again.
  it.each<[PortalPresentationState, string]>([
    ['not_opened', 'Не відкрито'],
    ['awaiting_funds', 'Призупинено'],
  ])('one attempt, %s and reviewed after it: each is told', async (state, words) => {
    serve([waiting()])
    await openStep('t1')
    serve([attempt_('a', state)])
    await refresh()
    expect(step('t1')).toHaveTextContent(words)
    serve([passed()])
    await refresh()
    expect(step('t1')).toHaveTextContent('100/100 · складено')
    expect(courseReads()).toBe(3)
  })

  it('the attempt before the last has passed, the last is still under review', async () => {
    serve([waiting('b'), waiting()])
    await openStep('t1')
    serve([waiting('b'), passed()])
    await refresh()
    expect(step('t1')).toHaveTextContent('На перевірці · 100/100 · складено')
    expect(counter()).toEqual(ALL)
    expect(courseReads()).toBe(2)
  })

  const failed = attempt_('a', 'reviewed', 90)
  it.each<[string, PortalSubmissionListItem[], PortalSubmissionListItem, string]>([
    ['a higher score', [attempt_('a', 'reviewed', 40)], passed('c'), '100/100 · складено'],
    ['the same score, passed now', [failed], attempt_('c', 'reviewed', 90, true), '90/100 · складено'],
    [
      'another score, below the best that has not passed',
      [attempt_('b', 'reviewed', 80, true), failed],
      attempt_('c', 'reviewed', 85, true),
      '85/100 · складено',
    ],
  ])('one more attempt, sent from another device: %s', async (_, before, one, words) => {
    serve(before)
    await openStep('t1')
    serve([one, ...before])
    await refresh()
    expect(step('t1')).toHaveTextContent(words)
    expect(courseReads()).toBe(2)
  })

  it('passed before, sent again and passed the same', async () => {
    serve([passed()])
    await openStep('t1')
    serve([waiting('b'), passed()])
    fireEvent.click(screen.getByRole('checkbox', { name: 'а) так' }))
    fireEvent.click(screen.getByRole('button', { name: 'Надіслати відповіді' }))
    await settle()
    expect(step('t1')).toHaveTextContent('На перевірці')
    serve([passed('b'), passed()])
    await refresh()
    expect(step('t1')).not.toHaveTextContent('На перевірці')
    expect(courseReads()).toBe(3)
  })

  it.each([
    ['under review', [waiting()]],
    ['reviewed', [attempt_('b', 'reviewed', 40), passed()]],
    ['under review, one reviewed before it', [waiting('b'), attempt_('a', 'reviewed', 40)]],
    ['refused', [attempt_('b', 'not_opened'), attempt_('a', 'reviewed', 40)]],
    // The review was written, and broke after that: its score is not the best one.
    ['broken with a score', [attempt_('b', 'not_opened', 90), attempt_('a', 'reviewed', 40)]],
    ['not sent', []],
  ])('the course has it already, %s: it is not read again', async (_, attempts) => {
    serve(attempts)
    await openStep('t1')
    await refresh()
    expect(api.submissions).toHaveBeenCalledTimes(2)
    expect(courseReads()).toBe(1)
  })

  it('sent, and the list comes before the course: that is no outcome yet', async () => {
    serve([])
    await openStep('t1')
    api.submissions.mockResolvedValue([waiting()])
    api.courseMaterials.mockReturnValue(new Promise(() => {}))
    fireEvent.click(screen.getByRole('checkbox', { name: 'а) так' }))
    fireEvent.click(screen.getByRole('button', { name: 'Надіслати відповіді' }))
    await settle()
    expect(api.submissions).toHaveBeenCalledTimes(2)
    expect(courseReads()).toBe(2)
  })

  describe.each([['task'], ['project']])('a work of the student’s own: %s', (task_type) => {
    const more = { task_type, test_form: false }
    const OUTCOMES: [string, PortalSubmissionListItem, string][] = [
      ['reviewed', passed(), '100/100 · зараховано'],
      ['refused', attempt_('a', 'not_opened'), 'Не відкрито'],
      ['not an attempt', attempt_('a', 'not_an_attempt'), 'Не схоже на спробу'],
      ['held for units', attempt_('a', 'awaiting_funds'), 'Призупинено'],
    ]
    it.each(OUTCOMES)('on its way, then "refresh": %s', async (_, outcome, words) => {
      serve([waiting()], undefined, more)
      await openStep('t1')
      expect(step('t1')).toHaveTextContent('На перевірці')
      serve([outcome], undefined, more)
      await refresh()
      expect(step('t1')).toHaveTextContent(words)
      expect(step('t1')).not.toHaveTextContent('На перевірці')
      expect(courseReads()).toBe(2)
      await refresh()
      expect(courseReads()).toBe(2)
    })

    it.each(OUTCOMES)('come back to, the first list is newer: %s', async (_, outcome, words) => {
      serve([waiting()], undefined, more)
      const router = await openStep('t1')
      await act(() => router.navigate(`${LESSON}/n1/m1`))
      serve([outcome], undefined, more)
      await act(() => router.navigate(`${LESSON}/n1/t1`))
      await settle()
      expect(step('t1')).toHaveTextContent(words)
      expect(courseReads()).toBe(2)
    })

    it('refused before the student came: the course has it, and is not read again', async () => {
      serve([attempt_('a', 'not_opened')], undefined, more)
      await openStep('t1')
      await settle()
      await refresh()
      expect(courseReads()).toBe(1)
    })

    it('the course could not be read: nothing of it is said, and "refresh" tries again', async () => {
      serve([waiting()], undefined, more)
      await openStep('t1')
      serve([attempt_('a', 'not_opened')], undefined, more)
      api.courseMaterials.mockRejectedValueOnce(new PortalApiError(503, 'x'))
      await refresh()
      expect(screen.queryByText('Не вдалося завантажити матеріали курсу.')).toBeNull()
      await refresh()
      expect(step('t1')).toHaveTextContent('Не відкрито')
      expect(courseReads()).toBe(3)
    })
  })

  it('homework reads the course again itself, once', async () => {
    const more = { task_type: 'task', test_form: false }
    serve([waiting()], undefined, more)
    await openStep('t1')
    serve([passed()], undefined, more)
    await refresh()
    expect(step('t1')).toHaveTextContent('100/100 · зараховано')
    expect(courseReads()).toBe(2)
    await refresh()
    expect(courseReads()).toBe(2)
  })
})

describe('a material the author has moved to another lesson', () => {
  const moved = () =>
    course(section('n1', [material('m1')]), section('n2', [read('m5')], [section('n2a', [read('m9')])]))

  it.each([
    ['from a lesson that is still there', 'n1'],
    ['from a lesson that is gone', 'gone'],
  ])('its old link leads to it, %s', async (_, lesson) => {
    api.courseMaterials.mockResolvedValue(moved())
    const router = await openAt(`${LESSON}/${lesson}/m9`)
    expect(await screen.findByRole('heading', { level: 2, name: 'Назва m9' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Заняття n2' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe(`${LESSON}/n2/m9`)
    expect(router.state.historyAction).toBe('REPLACE')
    expect(api.material.mock.calls).toEqual([['m9']])
  })

  it('to a place outside the lessons', async () => {
    api.courseMaterials.mockResolvedValue({ ...moved(), documents: [read('m0')] })
    const router = await openAt(`${LESSON}/n1/m0`)
    expect(router.state.location.pathname).toBe(`${LESSON}/r/m0`)
  })

  it('while the student is on it: the step stays until they leave it', async () => {
    api.courseMaterials
      .mockResolvedValueOnce(course(section('n1', [material('m1'), material('m9')])))
      .mockResolvedValue(moved())
    const router = await openStep('m9')
    await waitFor(() => expect(api.courseMaterials).toHaveBeenCalledTimes(2))
    await act(async () => {})
    expect(router.state.location.pathname).toBe(`${LESSON}/n1/m9`)
    expect(screen.getByRole('heading', { level: 1, name: 'Заняття n1' })).toBeInTheDocument()
    expect(api.material).toHaveBeenCalledTimes(1)
  })

  it('one that is nowhere in the course is not available', async () => {
    api.courseMaterials.mockResolvedValue(moved())
    await openAt(`${LESSON}/n1/gone`)
    expect(screen.getByText('Матеріал недоступний.')).toBeInTheDocument()
  })
})
