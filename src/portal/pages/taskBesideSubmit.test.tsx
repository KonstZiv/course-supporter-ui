import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import type {
  PortalMaterialItem,
  PortalMaterialTreeNode,
  PortalPresentationState,
  PortalSubmissionDetail,
  PortalSubmissionListItem,
  PortalVerdict,
} from '../types'

// A step whose work is a file — homework, a project: the task or the result, one
// in place of the other, with the place to submit beside it (three columns) or
// under it (two); on a phone, three tabs. Through the real router; the requests
// are mocked.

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
import { usePortalSession } from '../stores/session'

const T = '019eda80-67ea-7060-b4c4-9dc85761690e'
const STEP = `/${T}/courses/r/lessons/n1/h1`

const PASSED: PortalVerdict = { passed: true, correctness: 'correct' }
const FAILED: PortalVerdict = { passed: false, correctness: 'incorrect' }

const attempt = (
  id: string,
  state: PortalPresentationState,
  more: Partial<PortalSubmissionListItem> = {},
): PortalSubmissionListItem => ({
  id,
  status: 'x',
  presentation: { state, reason_code: null },
  score: state === 'reviewed' ? 72 : null,
  verdict: state === 'reviewed' ? FAILED : null,
  created_at: '2026-12-28T10:00:00Z',
  original_filename: `${id}.py`,
  rejection: null,
  not_opened: [],
  recovered_encoding: null,
  attempt_no: null,
  ...more,
})

const step = (more: Partial<PortalMaterialItem> = {}): PortalMaterialItem => ({
  id: 'h1',
  kind: 'task',
  label: 'Позивний',
  source_type: 'text',
  order: 0,
  task_type: 'task',
  base: null,
  overlay: { presentation: null, last: null, best: null },
  ...more,
})

const treeOf = (item: PortalMaterialItem): PortalMaterialTreeNode => ({
  id: 'r',
  title: 'Python Starter',
  order: 0,
  default_language: 'ukr',
  documents: [],
  children: [
    { id: 'n1', title: 'Вступ', order: 0, default_language: null, documents: [item], children: [] },
  ],
})

/** The tree and the list as the server gives them together: newest first. */
function given(attempts: PortalSubmissionListItem[], more: Partial<PortalMaterialItem> = {}) {
  const [last] = attempts
  const scored = attempts.filter((a) => a.presentation.state === 'reviewed' && a.score !== null)
  const best = scored.sort((a, b) => b.score! - a.score!)[0]
  api.courseMaterials.mockResolvedValue(
    treeOf(
      step({
        overlay: {
          presentation: last?.presentation ?? null,
          last: last ? { score: last.score, verdict: last.verdict } : null,
          best: best ? { score: best.score, verdict: best.verdict } : null,
        },
        ...more,
      }),
    ),
  )
  api.submissions.mockResolvedValue(attempts)
  api.submission.mockImplementation((id: string) =>
    Promise.resolve({
      ...attempts.find((a) => a.id === id)!,
      review_markdown: `Рецензія на ${id}`,
      structure: null,
      delta: null,
      own_feedback: null,
    } satisfies PortalSubmissionDetail),
  )
}

const widthBefore = window.innerWidth
const PHONE = 390
const TWO = 1024
const THREE = 1280
async function openStep(width: number, address = STEP) {
  window.innerWidth = width
  const router = createMemoryRouter([{ path: '*', element: <PortalApp /> }], {
    initialEntries: [address],
  })
  render(<RouterProvider router={router} />)
  await screen.findByRole('heading', { level: 2, name: 'Позивний' })
  // The step takes the focus to its name a moment after it is on screen.
  await act(async () => {})
  return router
}

const text = () => screen.getByText('Відкрити / Завантажити')
const file = () =>
  screen.getByLabelText<HTMLInputElement>(
    /^(Вибрати файли|Додати ще файл|Вибрати архів|Вибрати інший архів)$/,
  )
const SENT = "Роботу надіслано. Зазвичай перевірка триває кілька хвилин, а коли робіт багато — трохи довше, можливо, до кількох десятків хвилин. Результат зʼявиться тут сам, сторінку можна закрити."
const tab = (name: string) => screen.getByRole('tab', { name })
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const row = (id: string) => screen.getByText(`${id}.py`, { selector: 'li *' }).closest('li')!
/** The list has come and says it is empty; the hidden result says so too. */
const noAttempts = () =>
  screen.findByText('Ще немає спроб.', { selector: 'section[aria-label="Здати"] *' })
const review = (id: string) => screen.findByText(`Рецензія на ${id}`)
const before = (a: Element, b: Element) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

beforeEach(() => {
  localStorage.clear()
  window.scrollTo = vi.fn() as typeof window.scrollTo
  Element.prototype.scrollIntoView = vi.fn()
  for (const mock of Object.values(api)) mock.mockReset()
  api.me.mockResolvedValue({ interface_language: null })
  api.material.mockResolvedValue({ kind: 'external', url: 'https://example.com/x', slide_urls: null })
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

const NOT_REVIEWED: PortalPresentationState[] = [
  'in_progress',
  'not_opened',
  'not_an_attempt',
  'awaiting_funds',
]

describe('what is open first', () => {
  // Known from the tree: the attempts are never answered here.
  const neverListed = () => api.submissions.mockReturnValue(new Promise(() => undefined))

  it.each<[string, PortalSubmissionListItem[]]>([
    ['no attempts', []],
    ...NOT_REVIEWED.map((state): [string, PortalSubmissionListItem[]] => [state, [attempt('a', state)]]),
  ])('%s: the task', async (_, attempts) => {
    given(attempts)
    neverListed()
    await openStep(THREE)
    await waitFor(() => expect(text()).toBeVisible())
    expect(file()).toBeVisible()
    expect(screen.queryByText(/зі 100/)).toBeNull()
  })

  it('reviewed: the result in place of the task, the form beside it', async () => {
    given([attempt('a', 'reviewed')])
    neverListed()
    await openStep(THREE)
    expect(screen.getByText('Ще не зараховано: 72 зі 100')).toBeVisible()
    expect(file()).toBeVisible()
    await act(async () => undefined)
    expect(text()).not.toBeVisible()
  })

  it.each([
    ['no attempts', [], 'Завдання'],
    ['in review', [attempt('a', 'in_progress')], 'Завдання'],
    ['reviewed', [attempt('a', 'reviewed')], 'Зауваження'],
  ])('on a phone, %s: one tab of three', async (_, attempts, open) => {
    given(attempts)
    neverListed()
    await openStep(PHONE)
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'Завдання',
      'Здати',
      'Зауваження',
    ])
    expect(screen.getByRole('tab', { selected: true })).toHaveTextContent(open)
    expect(screen.getByRole('tabpanel', { name: open })).toBeVisible()
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1)
    expect(file()).not.toBeVisible()
  })

  it('two columns: the same one of the two, the form under it', async () => {
    given([attempt('a', 'reviewed')])
    await openStep(TWO)
    const score = screen.getByText('Ще не зараховано: 72 зі 100')
    expect(score).toBeVisible()
    await act(async () => undefined)
    expect(text()).not.toBeVisible()
    expect(before(score, file())).toBe(true)
    expect(screen.queryByRole('tab')).toBeNull()
  })

  it('two columns, nothing reviewed: the task, the form under it', async () => {
    given([attempt('a', 'in_progress')])
    await openStep(TWO)
    await waitFor(() => expect(row('a')).toBeVisible())
    expect(text()).toBeVisible()
    expect(before(text(), file())).toBe(true)
    expect(screen.getByText(/Вашу роботу перевіряють/)).not.toBeVisible()
  })
})

describe('the words of the result', () => {
  const rule = (threshold: number, required_unmet = false) => ({ threshold, required_unmet })
  const AGAIN = 'Виправте зауваження й здайте ще раз.'

  it.each([
    [72, { ...FAILED, pass_rule: rule(80) }, 'Ще не зараховано: 72 зі 100', `Щоб роботу зарахували, потрібно 80. ${AGAIN}`],
    [55, { ...FAILED, pass_rule: rule(70) }, 'Ще не зараховано: 55 зі 100', `Щоб роботу зарахували, потрібно 70. ${AGAIN}`],
    [0, { ...FAILED, pass_rule: null }, 'Ще не зараховано: 0 зі 100', AGAIN],
    // A server from before the rule.
    [72, FAILED, 'Ще не зараховано: 72 зі 100', AGAIN],
    [
      91,
      { ...FAILED, pass_rule: rule(70, true) },
      'Ще не зараховано: 91 зі 100',
      "Не виконано обов'язкову вимогу завдання. Виправте її й здайте ще раз.",
    ],
    [85, { ...PASSED, pass_rule: rule(80) }, 'Зараховано: 85 зі 100', null],
    [85, PASSED, 'Зараховано: 85 зі 100', null],
    [null, PASSED, 'Перевірено', null],
  ])('%s, %j', async (score, verdict, title, more) => {
    given([attempt('a', 'reviewed', { score, verdict })])
    await openStep(THREE)
    await review('a')
    const shown = screen.getByText(title, { selector: 'p' })
    expect(shown).toBeVisible()
    expect(shown.parentElement!.textContent).toContain(title + (more ?? ''))
    if (more === null) expect(screen.queryByText(/ще раз\.$/)).toBeNull()
    // The number is said once in the result.
    expect(screen.queryByText(`${score}/100`)).toBeNull()
  })
})

// The list of steps says "100/100 · passed" by the best attempt: the band must not
// say "not passed yet, submit again" of a later, worse one.
describe('the assignment has passed with another attempt', () => {
  const NOT_PASSED = 'Цю спробу не зараховано: 72 зі 100.'
  const REASSURED =
    "Не хвилюйтеся: завдання вже зараховано за іншою спробою, здавати ще раз не обов'язково."
  const worse = attempt('b', 'reviewed')
  const better = attempt('a', 'reviewed', { score: 100, verdict: PASSED })
  const overlay = (best: PortalVerdict | null) => ({
    presentation: worse.presentation,
    last: { score: 72, verdict: FAILED },
    best: best && { score: 100, verdict: best },
  })
  const expectReassured = () => {
    expect(screen.getByText(NOT_PASSED)).toBeVisible()
    expect(screen.getByText(REASSURED)).toBeVisible()
    expect(screen.queryByText(/Ще не зараховано|й здайте ще раз/)).toBeNull()
    expect(screen.getByText(NOT_PASSED).parentElement).toHaveClass('bg-amber-pale')
  }

  it('the last one is worse', async () => {
    given([worse, better])
    await openStep(THREE)
    await review('b')
    expectReassured()
    fireEvent.click(within(row('a')).getByRole('button'))
    expect(await screen.findByText('Зараховано: 100 зі 100')).toBeVisible()
    expect(screen.queryByText(REASSURED)).toBeNull()
  })

  it('an old one is opened', async () => {
    given([better, worse])
    await openStep(THREE)
    await review('a')
    fireEvent.click(within(row('b')).getByRole('button'))
    await review('b')
    expectReassured()
  })

  it('the list has not come yet: the tree knows', async () => {
    given([worse, better], { overlay: overlay(PASSED) })
    api.submissions.mockReturnValue(new Promise(() => undefined))
    await openStep(THREE)
    expectReassured()
  })

  it.each([
    ['none has', FAILED],
    ['nothing is known of a better one', null],
  ])('%s: as it was', async (_, best) => {
    given([worse, attempt('c', 'reviewed')], { overlay: overlay(best) })
    await openStep(THREE)
    await review('b')
    expect(screen.getByText('Ще не зараховано: 72 зі 100')).toBeVisible()
    expect(screen.queryByText(REASSURED)).toBeNull()
  })
})

describe('going between the parts', () => {
  const REVIEWED = [attempt('a', 'reviewed')]

  async function fillIn() {
    await screen.findByRole('option', { name: 'English' })
    fireEvent.change(file(), { target: { files: [new File(['print()'], 'main.py')] } })
    fireEvent.change(screen.getByLabelText('Коментар'), { target: { value: 'мій коментар' } })
    fireEvent.change(screen.getByLabelText('Мова рецензії'), { target: { value: 'eng' } })
  }
  const expectFilledIn = () => {
    expect(screen.getByRole('button', { name: 'Прибрати main.py' })).toBeVisible()
    expect(screen.getByLabelText('Коментар')).toHaveValue('мій коментар')
    expect(screen.getByLabelText('Мова рецензії')).toHaveValue('eng')
    expect(button('Надіслати на перевірку')).toBeEnabled()
  }

  it('on a phone the tabs take nothing of the form away', async () => {
    given(REVIEWED)
    await openStep(PHONE)
    fireEvent.click(tab('Здати'))
    await fillIn()
    fireEvent.click(tab('Завдання'))
    expect(text()).toBeVisible()
    expect(file()).not.toBeVisible()
    fireEvent.click(tab('Зауваження'))
    expect(await review('a')).toBeVisible()
    fireEvent.click(tab('Здати'))
    expectFilledIn()
    expect(api.submissions).toHaveBeenCalledTimes(1)
    expect(api.submission).toHaveBeenCalledTimes(1)
    expect(api.material).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['three columns', THREE],
    ['two columns', TWO],
  ])('%s: the task and the remarks in turn, the form left alone', async (_, width) => {
    given(REVIEWED)
    await openStep(width)
    const shown = await review('a')
    await fillIn()
    // Over the result, not under the whole review.
    expect(before(button('Текст завдання'), screen.getByText('Ще не зараховано: 72 зі 100'))).toBe(true)
    expect(before(button('Текст завдання'), shown)).toBe(true)
    fireEvent.click(button('Текст завдання'))
    expect(text()).toBeVisible()
    expect(screen.getByText('Рецензія на a')).not.toBeVisible()
    expect(before(button('Зауваження'), text())).toBe(true)
    fireEvent.click(button('Зауваження'))
    expect(screen.getByText('Рецензія на a')).toBeVisible()
    expect(text()).not.toBeVisible()
    expectFilledIn()
  })

  it('no attempts: no way to remarks that are not there', async () => {
    given([])
    await openStep(THREE)
    await noAttempts()
    expect(screen.queryByRole('button', { name: 'Зауваження' })).toBeNull()
  })

  it('no attempts on a phone: the tab says so', async () => {
    given([])
    await openStep(PHONE)
    fireEvent.click(tab('Зауваження'))
    expect(
      within(screen.getByRole('tabpanel', { name: 'Зауваження' })).getByText('Ще немає спроб.'),
    ).toBeVisible()
  })

  it('the tabs from the keyboard: arrows, Home, End; one stop for Tab', async () => {
    given([])
    await openStep(PHONE)
    const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key })
    tab('Завдання').focus()
    for (const [key, open] of [
      ['ArrowRight', 'Здати'],
      ['End', 'Зауваження'],
      ['ArrowRight', 'Завдання'],
      ['ArrowLeft', 'Зауваження'],
      ['Home', 'Завдання'],
    ] as const) {
      press(key)
      expect(tab(open)).toHaveFocus()
      expect(tab(open)).toHaveAttribute('aria-selected', 'true')
      expect(screen.getAllByRole('tab').filter((t) => t.tabIndex === 0)).toEqual([tab(open)])
      const panel = screen.getByRole('tabpanel', { name: open })
      expect(tab(open)).toHaveAttribute('aria-controls', panel.id)
    }
  })

  it('a phone turned on its side with no attempts, on remarks: the task is a press away', async () => {
    given([])
    await openStep(PHONE)
    fireEvent.click(tab('Зауваження'))
    await act(async () => {
      window.innerWidth = TWO
      window.dispatchEvent(new Event('resize'))
    })
    expect(text()).not.toBeVisible()
    fireEvent.click(button('Текст завдання'))
    expect(text()).toBeVisible()
  })

  it('a phone turned on its side and back keeps the tab and the form', async () => {
    given([])
    await openStep(PHONE)
    fireEvent.click(tab('Здати'))
    await fillIn()
    const turn = (width: number) =>
      act(async () => {
        window.innerWidth = width
        window.dispatchEvent(new Event('resize'))
      })
    await turn(TWO)
    expect(text()).toBeVisible()
    expectFilledIn()
    await turn(PHONE)
    expect(tab('Здати')).toHaveAttribute('aria-selected', 'true')
    expectFilledIn()
  })
})

describe('an earlier attempt', () => {
  const TWO_REVIEWED = [
    attempt('second', 'reviewed', { score: 85, verdict: PASSED }),
    attempt('first', 'reviewed'),
  ]

  it('opens in the middle, and its row says it is the one', async () => {
    given(TWO_REVIEWED)
    await openStep(THREE)
    await review('second')
    const current = () => within(row('second').parentElement!).getAllByRole('button', { current: true })
    expect(current()).toEqual([within(row('second')).getByRole('button')])
    fireEvent.click(within(row('first')).getByRole('button'))
    const shown = await review('first')
    expect(row('first')).not.toContainElement(shown)
    expect(screen.getByText('Цю спробу не зараховано: 72 зі 100.')).toBeVisible()
    expect(screen.queryByText('Рецензія на second')).toBeNull()
    expect(current()).toEqual([within(row('first')).getByRole('button')])
    // The task's text on screen: no attempt is open.
    fireEvent.click(button('Текст завдання'))
    expect(within(row('first')).getByRole('button')).not.toHaveAttribute('aria-current')
    // And back to the same one.
    fireEvent.click(button('Зауваження'))
    expect(screen.getByText('Рецензія на first')).toBeVisible()
  })

  it('on a phone opens the tab of the remarks, which says whose they are', async () => {
    given(TWO_REVIEWED)
    await openStep(PHONE)
    fireEvent.click(tab('Здати'))
    await waitFor(() => expect(row('first')).toBeVisible())
    fireEvent.click(within(row('first')).getByRole('button'))
    expect(tab('Зауваження')).toHaveAttribute('aria-selected', 'true')
    const panel = screen.getByRole('tabpanel', { name: 'Зауваження' })
    expect(panel).toHaveFocus()
    expect(await within(panel).findByText('Рецензія на first')).toBeVisible()
    expect(within(panel).getByText(/first\.py/)).toBeVisible()
  })

  it.each([
    ['not_an_attempt', /не схоже на рішення цього завдання/],
    ['not_opened', /Роботу не перевірено/],
    ['awaiting_funds', /Перевірку призупинено/],
    ['in_progress', /Вашу роботу перевіряють/],
  ] as const)('not reviewed (%s): its reason, and no request', async (state, reason) => {
    given([attempt('second', 'in_progress'), attempt('first', state)])
    await openStep(THREE)
    await waitFor(() => expect(row('first')).toBeVisible())
    fireEvent.click(within(row('first')).getByRole('button'))
    const shown = screen.getByText(reason)
    expect(shown).toBeVisible()
    expect(row('first')).not.toContainElement(shown)
    expect(text()).not.toBeVisible()
    expect(api.submission).not.toHaveBeenCalled()
  })

  it('two columns: in place of the task', async () => {
    given([attempt('second', 'in_progress'), attempt('first', 'reviewed')])
    await openStep(TWO)
    await waitFor(() => expect(row('first')).toBeVisible())
    fireEvent.click(within(row('first')).getByRole('button'))
    expect(await review('first')).toBeVisible()
    expect(text()).not.toBeVisible()
    fireEvent.click(button('Текст завдання'))
    expect(text()).toBeVisible()
  })
})

describe('the review comes', () => {
  const refresh = () => fireEvent.click(button('Оновити список спроб'))

  it.each([
    ['three columns', THREE],
    ['two columns', TWO],
    ['a phone', PHONE],
  ])('after "refresh", %s: its result opens', async (_, width) => {
    given([attempt('b', 'in_progress'), attempt('a', 'reviewed')])
    await openStep(width)
    if (width === PHONE) fireEvent.click(tab('Здати'))
    await waitFor(() => expect(row('b')).toBeVisible())
    given([attempt('b', 'reviewed', { score: 88, verdict: PASSED }), attempt('a', 'reviewed')])
    refresh()
    expect(await review('b')).toBeVisible()
    expect(screen.getByText('Зараховано: 88 зі 100')).toBeVisible()
    if (width === PHONE) expect(tab('Зауваження')).toHaveAttribute('aria-selected', 'true')
    else expect(text()).not.toBeVisible()
    // The list of steps says the same.
    await waitFor(() => expect(api.courseMaterials).toHaveBeenCalledTimes(2))
  })

  // The mark takes the outline of the focus away (by the stylesheet, seen in a browser).
  it.each([
    ['three columns', THREE],
    ['a phone', PHONE],
  ])('%s: the page brings the focus to it without an outline, the keyboard with one', async (_, width) => {
    given([attempt('b', 'in_progress')])
    await openStep(width)
    if (width === PHONE) fireEvent.click(tab('Здати'))
    await waitFor(() => expect(row('b')).toBeVisible())
    given([attempt('b', 'reviewed', { score: 88, verdict: PASSED })])
    refresh()
    const panel = (await review('b')).closest('section')!
    expect(panel).toHaveFocus()
    expect(panel).toHaveAttribute('data-brought')
    // To another window and back: in this one the focus has not left it.
    fireEvent.blur(panel)
    expect(panel).toHaveAttribute('data-brought')
    act(() => panel.blur())
    act(() => panel.focus())
    expect(panel).not.toHaveAttribute('data-brought')
  })

  // The course was read before the review came; the list of attempts is the first
  // to know: the student went on to other steps and is back.
  describe('while the student was on other steps', () => {
    const cameMeanwhile = () => {
      given([attempt('a', 'in_progress')])
      api.submissions.mockResolvedValue([attempt('a', 'reviewed')])
    }

    it.each([
      ['three columns', THREE],
      ['two columns', TWO],
      ['a phone', PHONE],
    ])('%s: the result opens, and the course is read again', async (_, width) => {
      cameMeanwhile()
      await openStep(width)
      expect(await review('a')).toBeVisible()
      expect(text()).not.toBeVisible()
      await waitFor(() => expect(api.courseMaterials).toHaveBeenCalledTimes(2))
    })

    it.each([
      ['three columns', THREE],
      ['a phone', PHONE],
    ])('%s, the task already being read: it stays, and the button or the tab leads to the result', async (_, width) => {
      cameMeanwhile()
      let answer!: (rows: PortalSubmissionListItem[]) => void
      api.submissions.mockReturnValue(new Promise((resolve) => (answer = resolve)))
      await openStep(width)
      const scrolled = vi.spyOn(window, 'scrollY', 'get').mockReturnValue(300)
      await act(async () => answer([attempt('a', 'reviewed')]))
      expect(text()).toBeVisible()
      expect(await screen.findByText('Рецензія на a')).not.toBeVisible()
      // The list of steps learns of it all the same.
      await waitFor(() => expect(api.courseMaterials).toHaveBeenCalledTimes(2))
      expect(text()).toBeVisible()
      scrolled.mockRestore()
      fireEvent.click(width === PHONE ? tab('Зауваження') : button('Зауваження'))
      expect(await review('a')).toBeVisible()
    })

    it('a student who has already gone to the form stays there', async () => {
      cameMeanwhile()
      let answer!: (rows: PortalSubmissionListItem[]) => void
      api.submissions.mockReturnValue(new Promise((resolve) => (answer = resolve)))
      await openStep(PHONE)
      fireEvent.click(tab('Здати'))
      await act(async () => answer([attempt('a', 'reviewed')]))
      expect(tab('Здати')).toHaveAttribute('aria-selected', 'true')
      expect(row('a')).toBeVisible()
      await waitFor(() => expect(api.courseMaterials).toHaveBeenCalledTimes(2))
    })
  })

  it('"refresh" without news moves nothing', async () => {
    given([attempt('b', 'in_progress'), attempt('a', 'reviewed')])
    await openStep(THREE)
    await waitFor(() => expect(row('b')).toBeVisible())
    refresh()
    await waitFor(() => expect(api.submissions).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(row('b')).toBeVisible())
    expect(text()).toBeVisible()
    expect(screen.queryByText('Рецензія на a')).toBeNull()
  })

  it('the attempts could not be read: said in the middle too, not loading forever', async () => {
    given([attempt('a', 'reviewed')])
    api.submissions.mockRejectedValueOnce(new Error('offline'))
    await openStep(THREE)
    await waitFor(() =>
      expect(screen.getAllByText('Не вдалося завантажити спроби.')).toHaveLength(2),
    )
    expect(screen.getByText('Ще не зараховано: 72 зі 100')).toBeVisible()
    refresh()
    expect(await review('a')).toBeVisible()
    expect(screen.queryByText('Не вдалося завантажити спроби.')).toBeNull()
  })
})

// While a work is under review the most it may cost is set aside. The review takes
// its price and gives the rest back.
describe('the units after a review', () => {
  const units = (available_units: number) =>
    api.estimateTask.mockResolvedValue({
      price_units: 115,
      available_units,
      enough: true,
      missing_units: 0,
      charging_enabled: true,
      basis: 'typical',
      paid_by: 'self',
    })
  const left = (n: string) => screen.queryByText(new RegExp(`У вас доступно ${n} юніт`))
  const refresh = () => fireEvent.click(button('Оновити список спроб'))
  const come = () => {
    given([attempt('b', 'reviewed'), attempt('a', 'reviewed')])
    units(1708)
    refresh()
  }

  it('the price is asked again when the result comes: what was set aside is back', async () => {
    given([attempt('b', 'in_progress'), attempt('a', 'reviewed')])
    units(1631)
    await openStep(THREE)
    await waitFor(() => expect(row('b')).toBeVisible())
    expect(left('1\\s631')).toBeVisible()
    come()
    await waitFor(() => expect(left('1\\s708')).toBeVisible())
    expect(left('1\\s631')).toBeNull()
    // Nobody has bought anything.
    expect(screen.queryByText('Юнітів тепер вистачає.')).toBeNull()
    expect(api.estimateTask).toHaveBeenCalledTimes(2)
  })

  it('for the file chosen meanwhile, which stays', async () => {
    given([attempt('b', 'in_progress')])
    units(1631)
    await openStep(THREE)
    await waitFor(() => expect(row('b')).toBeVisible())
    const next = new File(['print()'], 'next.py')
    fireEvent.change(file(), { target: { files: [next] } })
    await waitFor(() => expect(api.estimateTask).toHaveBeenCalledTimes(2))
    come()
    await waitFor(() => expect(left('1\\s708')).toBeVisible())
    expect(api.estimateTask).toHaveBeenCalledTimes(3)
    expect(api.estimateTask.mock.calls[2]![1]).toBe(next)
    expect(screen.getByText('next.py')).toBeVisible()
  })

  it('of a work sent from this very page', async () => {
    given([])
    units(1823)
    await openStep(THREE)
    await noAttempts()
    fireEvent.change(file(), { target: { files: [new File(['print()'], 'b.py')] } })
    await waitFor(() => expect(button('Надіслати на перевірку')).toBeEnabled())
    given([attempt('new', 'in_progress')])
    fireEvent.click(button('Надіслати на перевірку'))
    await screen.findByText(SENT)
    await waitFor(() => expect(row('new')).toBeVisible())
    // What is set aside may not be counted yet: nothing is said of the units.
    expect(screen.queryByText(/У вас доступно/)).toBeNull()
    const asked = api.estimateTask.mock.calls.length
    given([attempt('new', 'reviewed')])
    units(1708)
    refresh()
    await waitFor(() => expect(left('1\\s708')).toBeVisible())
    expect(api.estimateTask).toHaveBeenCalledTimes(asked + 1)
  })

  it('of a test answered with a file: its attempt is there, not its result', async () => {
    given([], { task_type: 'test' })
    units(1823)
    await openStep(THREE)
    await screen.findByText('Ще немає спроб.')
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File(['1а'], 'a.txt')] } })
    await waitFor(() => expect(button('Надіслати')).toBeEnabled())
    const asked = api.estimateTask.mock.calls.length
    given([attempt('new', 'in_progress')], { task_type: 'test' })
    fireEvent.click(button('Надіслати'))
    await waitFor(() => expect(screen.queryByText('Ще немає спроб.')).toBeNull())
    // The form is empty again, and that is the one time it asks.
    await waitFor(() => expect(api.estimateTask).toHaveBeenCalledTimes(asked + 1))
    await act(async () => {})
    expect(api.estimateTask).toHaveBeenCalledTimes(asked + 1)
    expect(screen.queryByText(/У вас доступно/)).toBeNull()
  })

  it('is not asked when there is no news', async () => {
    given([attempt('b', 'in_progress'), attempt('a', 'reviewed')])
    units(1631)
    await openStep(THREE)
    await waitFor(() => expect(row('b')).toBeVisible())
    refresh()
    await waitFor(() => expect(api.submissions).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(row('b')).toBeVisible())
    expect(api.estimateTask).toHaveBeenCalledTimes(1)
  })
})

describe('work sent', () => {
  const send = async () => {
    fireEvent.change(file(), { target: { files: [new File(['print()'], 'main.py')] } })
    given([attempt('new', 'in_progress'), attempt('a', 'reviewed')])
    fireEvent.click(button('Надіслати на перевірку'))
  }

  it.each([
    ['beside', THREE],
    ['over', TWO],
  ])('the result %s the form: it stays, the new attempt stands by the form', async (_, width) => {
    given([attempt('a', 'reviewed')])
    await openStep(width)
    await review('a')
    await send()
    await waitFor(() => expect(row('new')).toBeVisible())
    expect(row('new')).toHaveTextContent('На перевірці')
    expect(screen.getByText('Рецензія на a')).toBeVisible()
    expect(text()).not.toBeVisible()
    expect(api.submission).toHaveBeenCalledTimes(1)
  })

  it.each([['Завдання'], ['Здати'], ['Зауваження']])(
    'on a phone, accepted while «%s» is open: the form says so; the remarks are then of this work',
    async (open) => {
    given([attempt('a', 'reviewed')])
    await openStep(PHONE)
    await review('a')
    fireEvent.click(tab('Здати'))
    let accept!: () => void
    api.submitTask.mockReturnValue(
      new Promise((resolve) => {
        accept = () => resolve({ submission_id: 'new', status: 'received', duplicate: false })
      }),
    )
    await send()
    fireEvent.click(tab(open))
    await waitFor(() => expect(api.submitTask).toHaveBeenCalled())
    await act(async () => accept())
    await waitFor(() => expect(row('new')).toBeVisible())
    expect(tab('Здати')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText(SENT)).toBeVisible()
    const brought = screen.getByRole('tabpanel', { name: 'Здати' }).hasAttribute('data-brought')
    expect(brought).toBe(open !== 'Здати')
    fireEvent.click(tab('Зауваження'))
    expect(screen.getByText(/Вашу роботу перевіряють/)).toBeVisible()
    expect(screen.queryByText('Рецензія на a')).toBeNull()
    },
  )

  describe('the word that it is sent', () => {
    const reload = async (rows: PortalSubmissionListItem[]) => {
      given(rows)
      fireEvent.click(button('Оновити список спроб'))
      await act(async () => {})
    }
    async function sentAndListed() {
      given([])
      await openStep(THREE)
      await noAttempts()
      fireEvent.change(file(), { target: { files: [new File(['print()'], 'main.py')] } })
      given([attempt('new', 'in_progress')])
      fireEvent.click(button('Надіслати на перевірку'))
      await waitFor(() => expect(row('new')).toBeVisible())
    }

    it('stays while the work is under review', async () => {
      const below = { top: 744, bottom: 788 } as DOMRect
      const place = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(below)
      await sentAndListed()
      place.mockRestore()
      expect(screen.getByText(SENT)).toBeVisible()
      const { contexts } = vi.mocked(Element.prototype.scrollIntoView).mock
      expect(contexts.map((e) => (e as Element).textContent)).toContain(SENT)
      await reload([attempt('new', 'in_progress')])
      expect(screen.getByText(SENT)).toBeVisible()
    })

    it.each<PortalPresentationState>(['reviewed', 'not_opened', 'not_an_attempt', 'awaiting_funds'])(
      'goes once the work is %s',
      async (state) => {
        await sentAndListed()
        await reload([attempt('new', state)])
        await waitFor(() => expect(screen.queryByText(SENT)).toBeNull())
      },
    )

    it('goes when a new file is chosen', async () => {
      await sentAndListed()
      fireEvent.change(file(), { target: { files: [new File(['x'], 'main.py')] } })
      expect(screen.queryByText(SENT)).toBeNull()
    })
  })

  it('a review of an earlier work that came meanwhile does not take the task away', async () => {
    given([attempt('a', 'in_progress')])
    await openStep(THREE)
    await waitFor(() => expect(row('a')).toBeVisible())
    await send()
    await waitFor(() => expect(row('new')).toBeVisible())
    expect(row('a')).toHaveTextContent('72/100')
    expect(text()).toBeVisible()
    expect(screen.queryByText('Рецензія на a')).toBeNull()
  })

  it('a "refresh" that failed before is not asked for by the work sent after it', async () => {
    given([attempt('a', 'in_progress')])
    await openStep(THREE)
    await waitFor(() => expect(row('a')).toBeVisible())
    api.submissions.mockRejectedValueOnce(new Error('offline'))
    fireEvent.click(button('Оновити список спроб'))
    await waitFor(() => expect(screen.getAllByText('Не вдалося завантажити спроби.')[0]).toBeVisible())
    await send()
    await waitFor(() => expect(row('new')).toBeVisible())
    expect(text()).toBeVisible()
    expect(screen.queryByText('Рецензія на a')).toBeNull()
  })

  it.each<[string, () => Promise<unknown>, RegExp]>([
    ['the network fails', () => Promise.reject(new Error('offline')), /Не вдалося надіслати/],
    [
      'the units are short after all',
      () =>
        Promise.reject(
          new PortalApiError(402, 'x', {
            detail: {
              code: 'insufficient_units',
              details: { price_units: 14, available_units: 3, missing_units: 11 },
            },
          }),
        ),
      /Не вистачає 11 юнітів/,
    ],
    [
      'the same work was sent before',
      () => Promise.resolve({ submission_id: 'a', status: 'received', duplicate: true }),
      /Цю роботу ви вже здавали/,
    ],
  ])('on a phone, %s while another tab is open: the form comes back and says so', async (_, answer, words) => {
    given([])
    await openStep(PHONE)
    fireEvent.click(tab('Здати'))
    fireEvent.change(file(), { target: { files: [new File(['print()'], 'main.py')] } })
    let settle!: () => void
    api.submitTask.mockReturnValue(new Promise<void>((resolve) => (settle = resolve)).then(answer))
    fireEvent.click(button('Надіслати на перевірку'))
    fireEvent.click(tab('Завдання'))
    await waitFor(() => expect(text()).toBeVisible())
    await act(async () => settle())
    expect(tab('Здати')).toHaveAttribute('aria-selected', 'true')
    expect(within(file().closest('form')!).getByText(words)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Прибрати main.py' })).toBeVisible()
  })

  it('the word that it is sent stands by the form', async () => {
    given([])
    await openStep(THREE)
    await noAttempts()
    expect(screen.getByRole('heading', { name: 'Здати роботу' })).toBeVisible()
    fireEvent.change(file(), { target: { files: [new File(['print()'], 'main.py')] } })
    api.submissions.mockReturnValue(new Promise(() => undefined))
    fireEvent.click(button('Надіслати на перевірку'))
    const word = await screen.findByText(SENT)
    expect(word.closest('form')).toContainElement(file())
    expect(text()).toBeVisible()
  })
})

describe('the place to submit', () => {
  it.each([
    ['no attempts', 'Здати роботу', []],
    ['one attempt, of any state', 'Здати ще раз', [attempt('a', 'not_an_attempt')]],
  ])('%s → «%s»', async (_, title, attempts) => {
    given(attempts)
    await openStep(THREE)
    expect(screen.getByRole('heading', { level: 3, name: title })).toBeVisible()
    expect(button('Надіслати на перевірку')).toBeInTheDocument()
  })

  const base = (state: 'ready' | 'pending' | 'failed') => ({
    version: 1,
    snapshot_hash: state === 'ready' ? 'h' : null,
    state,
  })
  it.each([
    ['ready', base('ready'), null],
    ['pending', base('pending'), 'Базовий проєкт готується — спробуйте пізніше.'],
    ['failed', base('failed'), 'Базовий проєкт не вдалося обробити.'],
    ['absent', null, null],
  ])('a project, its base %s: base, form, attempts, in this order', async (_, descriptor, note) => {
    given([], { task_type: 'project', base: descriptor })
    await openStep(PHONE)
    fireEvent.click(tab('Здати'))
    const panel = screen.getByRole('tabpanel', { name: 'Здати' })
    const headings = within(panel).getAllByRole('heading', { level: 3 })
    expect(headings.map((h) => h.textContent)).toEqual([
      ...(descriptor ? ['Базовий проєкт'] : []),
      'Здати роботу',
      'Мої спроби',
    ])
    if (note !== null) expect(within(panel).getByText(note)).toBeVisible()
    if (descriptor) {
      const download = button(/Завантажити базовий проєкт/) as HTMLButtonElement
      expect(download.disabled).toBe(descriptor.state !== 'ready')
    }
    fireEvent.change(file(), { target: { files: [new File(['x'], 'main.zip')] } })
    const send = button('Надіслати на перевірку') as HTMLButtonElement
    await waitFor(() => expect(send.disabled).toBe(descriptor !== null && descriptor.state !== 'ready'))
  })
})

describe('a test is as it was', () => {
  const QUESTIONS = {
    version: 'v1',
    accepting_answers: true,
    questions: [{ number: '1', text: 'Що виведе print(2)?', options: [{ label: 'а', text: '2' }] }],
  }

  it.each([
    ['answered in the form', true, 'Відповіді на тест'],
    ['answered with a file', false, 'Надіслати рішення'],
  ])('%s: under its text, its attempts unfold in place', async (_, test_form, title) => {
    api.testStructure.mockResolvedValue(QUESTIONS)
    given([attempt('a', 'reviewed')], { task_type: 'test', test_form })
    for (const width of [PHONE, THREE]) {
      await openStep(width)
      expect(screen.getByRole('heading', { level: 3, name: title })).toBeVisible()
      expect(screen.queryByRole('tab')).toBeNull()
      expect(screen.queryByText(/зі 100/)).toBeNull()
      expect(screen.queryByRole('button', { name: /^(Текст завдання|Зауваження)$/ })).toBeNull()
      const attempts = within(await waitFor(() => row('a')))
      fireEvent.click(attempts.getByRole('button', { expanded: false }))
      expect(await attempts.findByText('Рецензія на a')).toBeVisible()
      expect(attempts.getByText('72/100')).toBeVisible()
      cleanup()
    }
  })
})
