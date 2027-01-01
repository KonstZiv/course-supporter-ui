import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import type { PortalMaterialItem, PortalMaterialTreeNode } from '../types'

// The lesson page by its address, through the real router of the portal; its
// requests are mocked.

const api = vi.hoisted(() => ({
  me: vi.fn(),
  courseMaterials: vi.fn(),
  material: vi.fn(),
  submissions: vi.fn(),
  submitTask: vi.fn(),
  testStructure: vi.fn(),
  estimateTask: vi.fn(),
  submissionPolicy: vi.fn(),
  languages: vi.fn(),
  billingOutlook: vi.fn(),
}))
const portalLogin = vi.hoisted(() => vi.fn())
vi.mock('../api/portalClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/portalClient')>()
  return { ...actual, portalLogin, portalApi: { ...actual.portalApi, ...api } }
})

import { PortalApp } from '../App'
import { PortalApiError } from '../api/portalClient'
import { usePortalSession } from '../stores/session'

const T = '019eda80-67ea-7060-b4c4-9dc85761690e'
const COURSE = `/${T}/courses/r`
const LESSON = `${COURSE}/lessons`

const NO_ATTEMPTS = { presentation: null, last: null, best: null }
const IN_REVIEW = {
  presentation: { state: 'in_progress' as const, reason_code: null },
  last: { score: null, verdict: null },
  best: null,
}

const material = (
  id: string,
  source_type: PortalMaterialItem['source_type'],
  label: string,
  description: string | null = null,
): PortalMaterialItem => ({
  id,
  kind: 'material',
  label,
  description,
  source_type,
  order: 0,
  task_type: null,
  base: null,
  overlay: null,
  test_form: false,
})

const task = (
  id: string,
  task_type: string,
  label: string,
  more: Partial<PortalMaterialItem> = {},
): PortalMaterialItem => ({
  ...material(id, 'text', label),
  kind: 'task',
  task_type,
  overlay: NO_ATTEMPTS,
  ...more,
})

const section = (
  id: string,
  title: string,
  documents: PortalMaterialItem[],
  children: PortalMaterialTreeNode[] = [],
): PortalMaterialTreeNode => ({ id, title, order: 0, default_language: null, documents, children })

const LONG_NAME = 'Дуже довга назва матеріалу, яку автор написав повністю і яку студент має прочитати до кінця'

const FIRST_LESSON = section(
  'n1',
  'Вступ',
  [
    material('m1', 'video', 'Що таке програма', 'Навіщо компʼютеру інструкції.'),
    task('t2', 'test', 'Перевірте себе', { source_type: 'test_object' as never, test_form: true }),
    task('t3', 'task', 'Позивний', { description: 'Напишіть свою першу програму.' }),
  ],
  [
    section(
      'n1a',
      'Для допитливих',
      [material('m4', 'presentation', LONG_NAME, 'Усі слайди.')],
      [section('n1b', 'Ще глибше', [task('t5', 'short_task', 'Квиток на Місяць')])],
    ),
    section('n1c', 'Підрозділ без матеріалів', []),
  ],
)

const TREE: PortalMaterialTreeNode = {
  ...section(
    'r',
    'Python Starter',
    [material('m0', 'text', 'Як влаштовано курс'), material('m00', 'web', 'Сайт курсу')],
    [
      FIRST_LESSON,
      section('n2', 'Умови', [], [section('n2a', 'Порожній підрозділ', [])]),
      section('n3', 'Цикли', [material('m6', 'video', 'Цикл for')]),
    ],
  ),
  default_language: 'ukr',
}

const EXTERNAL = { kind: 'external' as const, url: 'https://example.com/x', slide_urls: null }

function signIn() {
  usePortalSession.getState().setSession({
    token: 'jwt',
    tenantId: T,
    studentId: '019edaa5-1111-7000-8000-000000000001',
    displayName: 'Олена',
  })
}

function openAt(...entries: string[]) {
  const router = createMemoryRouter([{ path: '*', element: <PortalApp /> }], {
    initialEntries: entries,
  })
  const view = render(<RouterProvider router={router} />)
  return { router, view, path: () => router.state.location.pathname }
}

const stepTitle = (name: string) => screen.findByRole('heading', { level: 2, name })
const stepList = () => screen.getByRole('navigation', { name: 'Кроки заняття' })
const stepLinks = () => within(stepList()).getAllByRole('link')
const next = () => screen.queryByRole('link', { name: /^Далі: / })
const back = () => screen.queryByRole('link', { name: 'Назад' })

const scrollTo = vi.fn()
const scrollIntoView = vi.fn()

// jsdom has <dialog> without its methods: what the browser's own do beside
// this — the page under it inert, Esc — is checked in a browser.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true
  this.querySelector('button')?.focus()
}
HTMLDialogElement.prototype.close = function () {
  if (!this.open) return
  this.open = false
  this.dispatchEvent(new Event('close'))
}

beforeEach(() => {
  localStorage.clear()
  scrollIntoView.mockReset()
  Element.prototype.scrollIntoView = scrollIntoView
  usePortalSession.getState().clear()
  for (const mock of Object.values(api)) mock.mockReset()
  portalLogin.mockReset()
  scrollTo.mockReset()
  window.scrollTo = scrollTo as typeof window.scrollTo
  api.me.mockResolvedValue({ interface_language: null })
  api.courseMaterials.mockResolvedValue(TREE)
  api.material.mockResolvedValue(EXTERNAL)
  api.submissions.mockResolvedValue([])
  api.languages.mockResolvedValue({ items: [], total: 0 })
  api.submissionPolicy.mockResolvedValue({ policies: {} })
  api.estimateTask.mockResolvedValue({
    price_units: 0,
    available_units: 0,
    enough: true,
    missing_units: 0,
    charging_enabled: false,
    basis: 'typical',
    paid_by: 'self',
  })
  api.testStructure.mockResolvedValue({
    version: 'v1',
    accepting_answers: true,
    questions: [{ number: '1', text: 'Що виведе print(2)?', options: [{ label: 'а', text: '2' }] }],
  })
  api.billingOutlook.mockResolvedValue({
    reviews_left: null,
    warning: null,
    expiring_soon: null,
    paid_by: 'self',
  })
})

describe('the address of a step', () => {
  beforeEach(signIn)

  it('opens that very step, and the same one after a reload', async () => {
    const { view, path } = openAt(`${LESSON}/n1/t3`)
    await stepTitle('Позивний')
    expect(screen.getByText('Крок 3 з 5. Домашнє завдання')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Вступ' })).toBeInTheDocument()
    view.unmount()
    openAt(path())
    await stepTitle('Позивний')
  })

  it('without a step opens the first one and leaves no entry of its own behind', async () => {
    const { router, path } = openAt(COURSE, `${LESSON}/n1`)
    await stepTitle('Що таке програма')
    expect(path()).toBe(`${LESSON}/n1/m1`)
    await act(() => router.navigate(-1))
    expect(path()).toBe(COURSE)
  })

  it.each([
    ['an unknown step', `${LESSON}/n1/gone`],
    ['an unknown lesson', `${LESSON}/gone/gone`],
    ['an unknown lesson without a step', `${LESSON}/gone`],
    ['an unknown step of a nested section, which is not a lesson', `${LESSON}/n1a/gone`],
  ])('%s → «Матеріал недоступний.» and the way back', async (_, address) => {
    openAt(address)
    expect(await screen.findByText('Матеріал недоступний.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Python Starter, усі заняття' })).toHaveAttribute(
      'href',
      COURSE,
    )
    expect(api.material).not.toHaveBeenCalled()
  })

  it('a lesson without materials says it is being prepared', async () => {
    openAt(`${LESSON}/n2`)
    expect(await screen.findByText('Заняття ще готується.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Умови' })).toBeInTheDocument()
  })

  it.each([
    [404, 'Курс не знайдено.'],
    [500, 'Не вдалося завантажити матеріали курсу.'],
  ])('the course answers %i → «%s»', async (status, text) => {
    api.courseMaterials.mockRejectedValue(new PortalApiError(status, 'x'))
    openAt(`${LESSON}/n1/m1`)
    expect(await screen.findByText(text)).toBeInTheDocument()
  })
})

describe('sign-in', () => {
  it('without a session brings the student back to the same step', async () => {
    portalLogin.mockResolvedValue({
      access_token: 'jwt',
      token_type: 'bearer',
      student_id: '019edaa5-1111-7000-8000-000000000001',
      display_name: 'Олена',
      interface_language: null,
    })
    const { path } = openAt(`${LESSON}/n1/t3`)
    fireEvent.change(await screen.findByLabelText('Логін'), { target: { value: 'olena' } })
    fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: 'secret' } })
    fireEvent.click(screen.getByRole('button', { name: /Увійти/ }))
    await stepTitle('Позивний')
    expect(path()).toBe(`${LESSON}/n1/t3`)
  })
})

describe('the list of steps', () => {
  beforeEach(signIn)

  it('numbers the steps through the nested sections, in the order of the tree', async () => {
    openAt(`${LESSON}/n1/t2`)
    await stepTitle('Перевірте себе')
    const links = stepLinks()
    expect(links.map((l) => l.getAttribute('href'))).toEqual(
      ['m1', 't2', 't3', 'm4', 't5'].map((id) => `${LESSON}/n1/${id}`),
    )
    links.forEach((link, i) => expect(link).toHaveTextContent(new RegExp(`^${i + 1}`)))
    const headings = within(stepList()).getAllByRole('heading', { level: 3 })
    expect(headings.map((h) => h.textContent)).toEqual(['Для допитливих', 'Ще глибше'])
  })

  it('marks the current step, and only it', async () => {
    openAt(`${LESSON}/n1/t3`)
    await stepTitle('Позивний')
    expect(stepLinks().map((l) => l.getAttribute('aria-current'))).toEqual([
      null,
      null,
      'step',
      null,
      null,
    ])
  })

  it('says the purpose of every step, and the state of a task', async () => {
    openAt(`${LESSON}/n1/m1`)
    await stepTitle('Що таке програма')
    const [video, test, homework, slides] = stepLinks()
    expect(video).toHaveTextContent('Навчальне відео')
    expect(video).not.toHaveTextContent('Не здано')
    expect(test).toHaveTextContent('Тест')
    expect(test).toHaveTextContent('Не здано')
    expect(homework).toHaveTextContent('Домашнє завдання')
    expect(slides).toHaveTextContent('Презентація')
  })

  it('describes only the steps after the current one', async () => {
    openAt(`${LESSON}/n1/t3`)
    await stepTitle('Позивний')
    const list = within(stepList())
    expect(list.queryByText('Навіщо компʼютеру інструкції.')).toBeNull()
    expect(list.queryByText('Напишіть свою першу програму.')).toBeNull()
    expect(list.getByText('Усі слайди.')).toBeInTheDocument()
    // The current step's own description stands by the step, a task's too.
    expect(screen.getByTestId('material-description')).toHaveTextContent(
      'Напишіть свою першу програму.',
    )
  })

  it('writes a long name in full', async () => {
    openAt(`${LESSON}/n1/m1`)
    await stepTitle('Що таке програма')
    const name = within(stepList()).getByText(LONG_NAME)
    for (let el: Element | null = name; el !== null && el !== stepList(); el = el.parentElement) {
      expect(el.className).not.toMatch(/truncate|line-clamp|text-ellipsis|whitespace-nowrap/)
    }
  })

  it('cuts a long description to three lines; by the step itself it is whole', async () => {
    const long = 'Лапки, плюс, зірочка і зворотна коса риска. '.repeat(11).trim()
    const lesson = section('n1', 'Вступ', [
      material('m1', 'video', 'Рядки', long),
      material('m2', 'video', 'Числа', long),
    ])
    api.courseMaterials.mockResolvedValue({ ...TREE, children: [lesson] })
    openAt(`${LESSON}/n1/m1`)
    await stepTitle('Рядки')
    expect(within(stepList()).getByText(long)).toHaveClass('line-clamp-3')
    const whole = screen.getByTestId('material-description')
    expect(whole).toHaveTextContent(long)
    for (let el: Element | null = whole; el !== null; el = el.parentElement) {
      expect(el.className).not.toMatch(/truncate|line-clamp|text-ellipsis|overflow-hidden/)
    }
  })

  it('materials outside the sections: the course itself, without the lessons', async () => {
    openAt(`${LESSON}/r/m00`)
    await stepTitle('Сайт курсу')
    expect(screen.getByText('Крок 2 з 2. Вебсторінка')).toBeInTheDocument()
    expect(stepLinks()).toHaveLength(2)
    expect(next()).toHaveTextContent('Далі: наступне заняття')
    expect(next()).toHaveAttribute('href', `${LESSON}/n1/m1`)
  })
})

describe('back and next', () => {
  beforeEach(signIn)

  it('the first step has no way back; next names what comes', async () => {
    openAt(`${LESSON}/n1/m1`)
    await stepTitle('Що таке програма')
    expect(back()).toBeNull()
    expect(next()).toHaveTextContent('Далі: тест')
    fireEvent.click(next()!)
    await stepTitle('Перевірте себе')
    expect(back()).toHaveAttribute('href', `${LESSON}/n1/m1`)
    expect(next()).toHaveTextContent('Далі: домашнє завдання')
  })

  it('the last step leads to the next lesson that has materials', async () => {
    openAt(`${LESSON}/n1/t5`)
    await stepTitle('Квиток на Місяць')
    expect(next()).toHaveTextContent('Далі: наступне заняття')
    fireEvent.click(next()!)
    await stepTitle('Цикл for')
    expect(screen.getByRole('heading', { level: 1, name: 'Цикли' })).toBeInTheDocument()
  })

  it('the last step of the last lesson has no next, and no button that does nothing', async () => {
    openAt(`${LESSON}/n3/m6`)
    await stepTitle('Цикл for')
    expect(next()).toBeNull()
    expect(back()).toBeNull()
  })

  it('stand after the form and the attempts of a task', async () => {
    openAt(`${LESSON}/n1/t3`)
    await stepTitle('Позивний')
    // The list says it beside the form; the result, hidden until there is one, too.
    const attempts = await screen.findByText('Ще немає спроб.', {
      selector: 'section[aria-label="Здати"] *',
    })
    expect(
      attempts.compareDocumentPosition(back()!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })
})

describe('a step opened', () => {
  beforeEach(signIn)

  it('asks for its own content once, and for no other step', async () => {
    openAt(`${LESSON}/n1/m1`)
    await stepTitle('Що таке програма')
    await screen.findByText('Відкрити / Завантажити')
    expect(api.material.mock.calls).toEqual([['m1']])
    fireEvent.click(stepLinks()[2]!)
    await stepTitle('Позивний')
    await screen.findByText('Відкрити / Завантажити')
    expect(api.material.mock.calls).toEqual([['m1'], ['t3']])
    expect(api.courseMaterials).toHaveBeenCalledTimes(1)
  })

  it('a test answered in the form: its content is not asked for, and nothing is red', async () => {
    // The server answers 404 for a test written in the system.
    api.material.mockRejectedValue(new PortalApiError(404, 'Material not found.'))
    openAt(`${LESSON}/n1/t2`)
    await screen.findByText('Відповіді на тест')
    await screen.findByText('Ще немає спроб.')
    expect(api.material).not.toHaveBeenCalled()
    expect(screen.queryByText('Матеріал недоступний.')).toBeNull()
    expect(screen.queryByText('Завантаження…')).toBeNull()
  })

  it('goes to the top of the page and moves the focus to the name of the step', async () => {
    openAt(`${LESSON}/n1/m1`)
    await stepTitle('Що таке програма')
    scrollTo.mockClear()
    fireEvent.click(next()!)
    expect(await stepTitle('Перевірте себе')).toHaveFocus()
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' })
  })

  it('starts the form of the next task empty', async () => {
    openAt(`${LESSON}/n1/t3`)
    fireEvent.change(await screen.findByLabelText('Коментар'), { target: { value: 'мій код' } })
    fireEvent.change(screen.getByLabelText('Вибрати файли'), {
      target: { files: [new File(['print()'], 'a.py')] },
    })
    expect(screen.getByRole('button', { name: 'Надіслати на перевірку' })).toBeEnabled()
    fireEvent.click(stepLinks()[4]!)
    await stepTitle('Квиток на Місяць')
    expect(screen.getByLabelText('Коментар')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Надіслати на перевірку' })).toBeDisabled()
    expect(api.submissions.mock.calls.map(([task]) => task)).toEqual(['t3', 't5'])
  })

  it('starts the next test without the ticks of the last one', async () => {
    const twoTests = section('n1', 'Вступ', [
      task('t1', 'test', 'Тест один', { test_form: true }),
      task('t2', 'test', 'Тест два', { test_form: true }),
    ])
    api.courseMaterials.mockResolvedValue({ ...TREE, children: [twoTests] })
    openAt(`${LESSON}/n1/t1`)
    fireEvent.click(await screen.findByRole('checkbox'))
    expect(screen.getByRole('checkbox')).toBeChecked()
    fireEvent.click(next()!)
    await stepTitle('Тест два')
    expect(await screen.findByRole('checkbox')).not.toBeChecked()
  })

  it('starts the next video unplayed, the same video too', async () => {
    api.material.mockResolvedValue({
      kind: 'external',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      slide_urls: null,
    })
    const videos = section('n1', 'Вступ', [
      material('v1', 'video', 'Перше'),
      material('v2', 'video', 'Друге'),
    ])
    api.courseMaterials.mockResolvedValue({ ...TREE, children: [videos] })
    openAt(`${LESSON}/n1/v1`)
    fireEvent.click(await screen.findByRole('button', { name: 'Відтворити відео: Перше' }))
    expect(screen.getByTitle('Перше')).toBeInTheDocument()
    fireEvent.click(next()!)
    await stepTitle('Друге')
    expect(await screen.findByRole('button', { name: 'Відтворити відео: Друге' })).toBeInTheDocument()
    expect(document.querySelector('iframe')).toBeNull()
  })
})

describe('after a submission', () => {
  beforeEach(signIn)

  it('the step stays, its state in the list is new, its content is not asked for again', async () => {
    const { path } = openAt(`${LESSON}/n1/t3`)
    fireEvent.change(await screen.findByLabelText('Вибрати файли'), {
      target: { files: [new File(['print()'], 'a.py')] },
    })
    api.submitTask.mockResolvedValue({ submission_id: 's', status: 'received', duplicate: false })
    let answer: (tree: PortalMaterialTreeNode) => void = () => undefined
    api.courseMaterials.mockReturnValue(
      new Promise<PortalMaterialTreeNode>((resolve) => {
        answer = resolve
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Надіслати на перевірку' }))
    await waitFor(() => expect(api.courseMaterials).toHaveBeenCalledTimes(2))
    // While the tree is read again the page stands as it was.
    expect(screen.getByRole('heading', { level: 2, name: 'Позивний' })).toBeInTheDocument()
    expect(screen.getByText("Роботу надіслано. Зазвичай перевірка триває кілька хвилин, а коли робіт багато — трохи довше, можливо, до кількох десятків хвилин. Результат з'явиться тут сам, сторінку можна закрити.")).toBeInTheDocument()
    const reviewed = FIRST_LESSON.documents.map((d) =>
      d.id === 't3' ? { ...d, overlay: IN_REVIEW } : d,
    )
    await act(async () =>
      answer({ ...TREE, children: [{ ...FIRST_LESSON, documents: reviewed }] }),
    )
    expect(stepLinks()[2]).toHaveTextContent('На перевірці')
    expect(screen.getByText("Роботу надіслано. Зазвичай перевірка триває кілька хвилин, а коли робіт багато — трохи довше, можливо, до кількох десятків хвилин. Результат з'явиться тут сам, сторінку можна закрити.")).toBeInTheDocument()
    expect(path()).toBe(`${LESSON}/n1/t3`)
    expect(api.material.mock.calls).toEqual([['t3']])
    expect(api.submissions).toHaveBeenCalledTimes(2)
  })

  const without = (id: string) => ({
    ...FIRST_LESSON,
    documents: FIRST_LESSON.documents.filter((d) => d.id !== id),
  })
  const pickFile = async () =>
    fireEvent.change(await screen.findByLabelText('Вибрати файли'), {
      target: { files: [new File(['print()'], 'a.py')] },
    })

  it.each([
    ['task', [without('t3')]],
    ['lesson', [section('n3', 'Цикли', [material('m6', 'video', 'Цикл for')])]],
  ])('the %s taken away meanwhile: the step and the word about the work stay', async (_, children) => {
    const { router } = openAt(`${LESSON}/n1/t3`)
    await pickFile()
    api.submitTask.mockResolvedValue({ submission_id: 's', status: 'received', duplicate: false })
    api.courseMaterials.mockResolvedValue({ ...TREE, children })
    fireEvent.click(screen.getByRole('button', { name: 'Надіслати на перевірку' }))
    await waitFor(() => expect(api.courseMaterials).toHaveBeenCalledTimes(2))
    await act(async () => undefined)
    expect(screen.getByRole('heading', { level: 1, name: 'Вступ' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Позивний' })).toBeInTheDocument()
    expect(screen.getByText("Роботу надіслано. Зазвичай перевірка триває кілька хвилин, а коли робіт багато — трохи довше, можливо, до кількох десятків хвилин. Результат з'явиться тут сам, сторінку можна закрити.")).toBeInTheDocument()
    expect(screen.queryByText('Матеріал недоступний.')).toBeNull()
    // Once left, it is no longer there to come back to.
    await act(() => router.navigate(COURSE))
    await act(() => router.navigate(-1))
    expect(await screen.findByText('Матеріал недоступний.')).toBeInTheDocument()
  })

  it('a step kept open is kept for its own address only', async () => {
    const { router } = openAt(`${LESSON}/n1/t3`)
    await stepTitle('Позивний')
    await act(() => router.navigate(`${LESSON}/n1/gone`))
    expect(screen.getByText('Матеріал недоступний.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2, name: 'Позивний' })).toBeNull()
  })

  it('left before the work was sent: the course page learns of it, a late old answer aside', async () => {
    const { router } = openAt(`${LESSON}/n1/t3`)
    await pickFile()
    let sent: (answer: unknown) => void = () => undefined
    api.submitTask.mockReturnValue(new Promise((resolve) => (sent = resolve)))
    fireEvent.click(screen.getByRole('button', { name: 'Надіслати на перевірку' }))
    let old: (tree: PortalMaterialTreeNode) => void = () => undefined
    api.courseMaterials.mockReturnValueOnce(new Promise((resolve) => (old = resolve)))
    await act(() => router.navigate(COURSE))
    const documents = FIRST_LESSON.documents.map((d) =>
      d.id === 't3' ? { ...d, overlay: IN_REVIEW } : d,
    )
    api.courseMaterials.mockResolvedValue({ ...TREE, children: [{ ...FIRST_LESSON, documents }] })
    await act(async () => sent({ submission_id: 's', status: 'received', duplicate: false }))
    await act(async () => old(TREE))
    fireEvent.click(await screen.findByRole('button', { name: 'Вступ 5 кроків' }))
    expect(screen.getByRole('link', { name: /Позивний/ })).toHaveTextContent('На перевірці')
  })
})

describe('the hint for a newcomer', () => {
  beforeEach(signIn)
  const HINT =
    'Проходьте кроки по порядку: відео, короткий тест, а наприкінці домашнє завдання. ' +
    'Щоб іти далі, натискайте кнопку внизу.'

  it('stands on the first step of the first lesson', async () => {
    openAt(`${LESSON}/n1/m1`)
    await stepTitle('Що таке програма')
    expect(screen.getByText(HINT)).toBeInTheDocument()
  })

  it.each([
    ['the second step', `${LESSON}/n1/t2`, 'Перевірте себе'],
    ['another lesson', `${LESSON}/n3/m6`, 'Цикл for'],
    ['the materials outside the lessons', `${LESSON}/r/m0`, 'Як влаштовано курс'],
  ])('is not on %s', async (_, address, name) => {
    openAt(address)
    await stepTitle(name)
    expect(screen.queryByText(HINT)).toBeNull()
  })

  it('is not on a later lesson made of the same steps', async () => {
    const later = section('n9', 'Цикли', [
      material('m9', 'video', 'Цикл for'),
      task('t9', 'test', 'Тест про цикли'),
      task('t10', 'task', 'Таблиця множення'),
    ])
    api.courseMaterials.mockResolvedValue({ ...TREE, children: [FIRST_LESSON, later] })
    openAt(`${LESSON}/n9/m9`)
    await stepTitle('Цикл for')
    expect(screen.queryByText(HINT)).toBeNull()
  })

  it('is gone once the student has sent any work in the course', async () => {
    const later = section('n3', 'Цикли', [task('t9', 'task', 'Таблиця', { overlay: IN_REVIEW })])
    api.courseMaterials.mockResolvedValue({ ...TREE, children: [FIRST_LESSON, later] })
    openAt(`${LESSON}/n1/m1`)
    await stepTitle('Що таке програма')
    expect(screen.queryByText(HINT)).toBeNull()
  })

  it.each([['m1'], ['t2'], ['homework']])(
    'is not shown in a lesson without what it names (%s)',
    async (missing) => {
      const documents = [
        material('m0a', 'text', 'Початок'),
        ...FIRST_LESSON.documents.filter((d) => d.id !== (missing === 'homework' ? 't3' : missing)),
      ]
      api.courseMaterials.mockResolvedValue({
        ...TREE,
        children: [{ ...FIRST_LESSON, documents, children: [] }],
      })
      openAt(`${LESSON}/n1/m0a`)
      await stepTitle('Початок')
      expect(screen.queryByText(HINT)).toBeNull()
    },
  )
})

// What a phone adds. Which of it shows at which width is the stylesheet's
// business, and jsdom has none: the widths are checked in a browser.
describe('on a phone: the list of steps over the page', () => {
  beforeEach(signIn)

  const opener = (steps = '5 кроків') => screen.getByRole('button', { name: `Усі ${steps} заняття` })
  const overlay = () => screen.queryByRole('dialog', { name: 'Кроки заняття' })
  const openList = async () => {
    fireEvent.click(opener())
    return within(await screen.findByRole('dialog', { name: 'Кроки заняття' }))
  }
  const lessonOfSteps = (count: number) =>
    section(
      'n1',
      'Вступ',
      Array.from({ length: count }, (_, i) => material(`s${i + 1}`, 'video', `Відео ${i + 1}`)),
    )

  it.each([
    [2, 'Усі 2 кроки заняття'],
    [5, 'Усі 5 кроків заняття'],
    [14, 'Усі 14 кроків заняття'],
    [21, 'Усі 21 крок заняття'],
  ])('a lesson of %i steps → «%s»', async (count, text) => {
    api.courseMaterials.mockResolvedValue({ ...TREE, children: [lessonOfSteps(count)] })
    openAt(`${LESSON}/n1/s1`)
    await stepTitle('Відео 1')
    expect(screen.getByRole('button', { name: text })).toBeInTheDocument()
  })

  it('a lesson of one step has no button', async () => {
    openAt(`${LESSON}/n3/m6`)
    await stepTitle('Цикл for')
    expect(screen.queryByRole('button', { name: /^Усі / })).toBeNull()
  })

  it('stands under the description and the hint, before the material', async () => {
    openAt(`${LESSON}/n1/m1`)
    const link = await screen.findByText('Відкрити / Завантажити')
    const order = [
      screen.getByTestId('material-description'),
      screen.getByText(/^Проходьте кроки по порядку/),
      opener(),
      link,
    ]
    order.slice(1).forEach((el, i) => {
      expect(order[i]!.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })
  })

  it('opens with the same steps and addresses, at the current one, the focus inside', async () => {
    openAt(`${LESSON}/n1/t3`)
    await stepTitle('Позивний')
    const beside = stepLinks().map((l) => l.getAttribute('href'))
    expect(overlay()).toBeNull()
    const list = await openList()
    expect(list.getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(beside)
    expect(overlay()).toContainElement(document.activeElement as HTMLElement)
    expect(scrollIntoView.mock.contexts).toEqual([list.getByRole('link', { current: 'step' })])
    expect(document.documentElement.style.overflow).toBe('hidden')
  })

  const CLOSINGS: [string, (router: ReturnType<typeof openAt>['router']) => unknown][] = [
    ['the cross', () => fireEvent.click(screen.getByRole('button', { name: 'Закрити перелік кроків' }))],
    ['Esc', () => (overlay() as HTMLDialogElement).close()],
    ['the phone’s own back', (router) => router.navigate(-1)],
    [
      'the step already open',
      () => fireEvent.click(within(overlay()!).getByRole('link', { current: 'step' })),
    ],
  ]

  it.each(CLOSINGS)('%s closes it: the same step, the focus on the button', async (_, close) => {
    const { router, path } = openAt(COURSE, `${LESSON}/n1/t3`)
    await stepTitle('Позивний')
    await openList()
    await act(async () => void (await close(router)))
    expect(overlay()).toBeNull()
    expect(opener()).toHaveFocus()
    expect(path()).toBe(`${LESSON}/n1/t3`)
    expect(document.documentElement.style.overflow).toBe('')
    // The list leaves nothing behind it: the next "back" leaves the lesson.
    await act(() => router.navigate(-1))
    expect(path()).toBe(COURSE)
  })

  it('the button pressed twice opens one list, and one closing closes it', async () => {
    const { router, path } = openAt(COURSE, `${LESSON}/n1/t3`)
    await stepTitle('Позивний')
    const button = opener()
    // A slow phone: the second press comes before the list is there.
    act(() => {
      button.click()
      button.click()
    })
    await screen.findByRole('dialog', { name: 'Кроки заняття' })
    fireEvent.click(screen.getByRole('button', { name: 'Закрити перелік кроків' }))
    await waitFor(() => expect(document.documentElement.style.overflow).toBe(''))
    expect(overlay()).toBeNull()
    await openList()
    fireEvent.click(screen.getByRole('button', { name: 'Закрити перелік кроків' }))
    await waitFor(() => expect(document.documentElement.style.overflow).toBe(''))
    await act(() => router.navigate(-1))
    expect(path()).toBe(COURSE)
  })

  it('the button pressed again over the open list adds nothing: one closing is enough', async () => {
    const { router, path } = openAt(COURSE, `${LESSON}/n1/t3`)
    await stepTitle('Позивний')
    const before = router.state.location.key
    // The address is new already, the list may not be over the button yet.
    const list = await openList()
    fireEvent.click(opener())
    await act(async () => {})
    fireEvent.click(list.getByRole('button', { name: 'Закрити перелік кроків' }))
    await waitFor(() => expect(router.state.location.key).toBe(before))
    expect(overlay()).toBeNull()
    expect(document.documentElement.style.overflow).toBe('')
    await openList()
    fireEvent.click(screen.getByRole('button', { name: 'Закрити перелік кроків' }))
    await waitFor(() => expect(router.state.location.key).toBe(before))
    await act(() => router.navigate(-1))
    expect(path()).toBe(COURSE)
  })

  it('a closed list lets the page scroll, whatever the history holds', async () => {
    const step = `${LESSON}/n1/t3`
    const router = createMemoryRouter([{ path: '*', element: <PortalApp /> }], {
      initialEntries: [1, 2].map(() => ({ pathname: step, state: { steps: true } })),
    })
    render(<RouterProvider router={router} />)
    await stepTitle('Позивний')
    await waitFor(() => expect(document.documentElement.style.overflow).toBe('hidden'))
    fireEvent.click(screen.getByRole('button', { name: 'Закрити перелік кроків' }))
    await act(async () => {})
    expect(overlay()).toBeNull()
    expect(document.documentElement.style.overflow).toBe('')
  })

  it('beside the step: the step already open, pressed again, is no new entry', async () => {
    const { router, path } = openAt(COURSE, `${LESSON}/n1/t3`)
    await stepTitle('Позивний')
    const current = () => within(stepList()).getByRole('link', { current: 'step' })
    fireEvent.click(current())
    fireEvent.click(current())
    await act(() => router.navigate(-1))
    expect(path()).toBe(COURSE)
  })

  // The second tap of two lands on the row that has just come under the finger.
  const tap = (el: Element, after: number, down = after, detail = 1) => {
    const at = (event: Event, ms: number) => {
      Object.defineProperty(event, 'timeStamp', { value: shownAt + ms })
      fireEvent(el, event)
    }
    if (down >= 0) at(createEvent.pointerDown(el), down)
    at(createEvent.click(el, { detail }), after)
  }
  let shownAt = 0

  it.each([
    ['at once', 40, 40],
    ['after a pause', 350, 300],
    ['begun too early, let go later', 500, 390],
    ['begun on the button, before the list', 30, -1],
  ])('a tap on a row %s after the list opens chooses nothing', async (_, after, down) => {
    const { path } = openAt(`${LESSON}/n1/m1`)
    await stepTitle('Що таке програма')
    shownAt = performance.now()
    const list = await openList()
    const row = list.getByRole('link', { name: /Позивний/ })
    tap(row, after, down)
    tap(list.getByRole('link', { current: 'step' }), after, down)
    await act(async () => undefined)
    expect(overlay()).toBeInTheDocument()
    expect(path()).toBe(`${LESSON}/n1/m1`)
    // A tap of its own, later, does.
    tap(row, 2000)
    await stepTitle('Позивний')
  })

  it('the keyboard and the cross work at once', async () => {
    openAt(`${LESSON}/n1/m1`)
    await stepTitle('Що таке програма')
    shownAt = performance.now()
    tap((await openList()).getByRole('button', { name: 'Закрити перелік кроків' }), 40)
    await waitFor(() => expect(overlay()).toBeNull())
    const list = await openList()
    // Enter on a link: a click no pointer made, `detail` is 0.
    tap(list.getByRole('link', { name: /Позивний/ }), 40, -1, 0)
    await stepTitle('Позивний')
  })

  it('a step chosen opens instead of the list; back leads to the step before', async () => {
    const { router, path } = openAt(`${LESSON}/n1/m1`)
    await stepTitle('Що таке програма')
    const list = await openList()
    fireEvent.click(list.getByRole('link', { name: /Позивний/ }))
    const chosen = await stepTitle('Позивний')
    await waitFor(() => expect(chosen).toHaveFocus())
    expect(overlay()).toBeNull()
    expect(document.documentElement.style.overflow).toBe('')
    await act(() => router.navigate(-1))
    await stepTitle('Що таке програма')
    expect(overlay()).toBeNull()
    expect(path()).toBe(`${LESSON}/n1/m1`)
  })
})

describe('on a phone: the row above and the ways on', () => {
  beforeEach(signIn)

  it('one name of the lesson, one way back to the course, one "next"', async () => {
    openAt(`${LESSON}/n1/t3`)
    await stepTitle('Позивний')
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getAllByText('Вступ')).toHaveLength(1)
    const way = screen.getByRole('link', { name: 'Python Starter, усі заняття' })
    expect(way.parentElement).toContainElement(screen.getByRole('heading', { level: 1 }))
    expect(way.parentElement).toHaveClass('max-lg:flex')
    expect(screen.getAllByRole('link', { name: /^Далі: / })).toHaveLength(1)
    expect(screen.getAllByRole('link', { name: 'Назад' })).toHaveLength(1)
  })

  it('the name of a video step is read before its video', async () => {
    api.material.mockResolvedValue({
      kind: 'external',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      slide_urls: null,
    })
    openAt(`${LESSON}/n1/m1`)
    const title = await stepTitle('Що таке програма')
    const play = await screen.findByRole('button', { name: /^Відтворити відео/ })
    expect(title.compareDocumentPosition(play) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(play.closest('.max-lg\\:order-first')).not.toBeNull()
  })
})

describe('on a phone: the word about a computer', () => {
  beforeEach(signIn)
  const COMPUTER =
    "Це завдання зручніше виконувати на комп'ютері. Увійдіть у портал там, " +
    'і воно чекатиме на вас на тому самому кроці.'
  const lesson = section('n1', 'Вступ', [
    material('m1', 'video', 'Відео'),
    task('h1', 'task', 'Домашнє'),
    task('h2', 'short_task', 'Коротке'),
    task('p1', 'project', 'Проєкт курсу'),
    task('q1', 'test', 'Тест у формі', { test_form: true }),
    task('q2', 'test', 'Тест файлом'),
  ])
  beforeEach(() => {
    api.courseMaterials.mockResolvedValue({ ...TREE, children: [lesson] })
  })

  it.each([
    ['h1', 'Домашнє'],
    ['h2', 'Коротке'],
    ['p1', 'Проєкт курсу'],
  ])('is on a step where a file is sent (%s), and not on a computer', async (id, name) => {
    openAt(`${LESSON}/n1/${id}`)
    await stepTitle(name)
    expect(screen.getByText(COMPUTER)).toHaveClass('lg:hidden')
  })

  it.each([
    ['m1', 'Відео'],
    ['q1', 'Тест у формі'],
    ['q2', 'Тест файлом'],
  ])('is not on a material or a test (%s)', async (id, name) => {
    openAt(`${LESSON}/n1/${id}`)
    await stepTitle(name)
    expect(screen.queryByText(COMPUTER)).toBeNull()
  })
})
