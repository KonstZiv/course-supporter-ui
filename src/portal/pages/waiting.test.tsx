import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import type {
  PortalMaterialItem,
  PortalMaterialTreeNode,
  PortalPresentationState,
  PortalSubmissionListItem,
  ReviewStructureV1,
} from '../types'
import { PortalApp } from '../App'
import { translate, type MessageKey } from '../../i18n/translate'
import { resetPortalLanguages } from '../languages'
import { usePortalSession } from '../stores/session'
import { resetSubmissionPolicy } from '../submissionPolicy'
import { useServiceStatus } from '../../serviceStatus/store'

// What the student sees while they wait: for a review on its way, for a server that
// is slow, and for one that was away. The whole portal with its own client; only
// `fetch` is played, and the clock is turned by hand.

const T = '019eda80-67ea-7060-b4c4-9dc85761690e'
const LESSON = `/${T}/courses/r/lessons/n1`
const SECOND = 1000
const MINUTE = 60 * SECOND

const SENT =
  "Роботу надіслано. Зазвичай перевірка триває кілька хвилин, а коли робіт багато — трохи довше, можливо, до кількох десятків хвилин. Результат зʼявиться тут сам, сторінку можна закрити."
const IN_REVIEW =
  "Вашу роботу перевіряють. Зазвичай це триває кілька хвилин, а коли робіт багато — трохи довше. Результат зʼявиться тут сам, сторінку можна закрити."
const READY = 'Результат готовий.'

const attempt = (
  id: string,
  state: PortalPresentationState,
  score: number | null = state === 'reviewed' ? 88 : null,
): PortalSubmissionListItem => ({
  id,
  status: state,
  presentation: { state, reason_code: null },
  score,
  verdict: score === null ? null : { passed: score >= 80, correctness: 'correct' },
  created_at: '2027-01-01T10:00:00Z',
  original_filename: `${id}.py`,
  rejection: null,
  not_opened: [],
  recovered_encoding: null,
  attempt_no: null,
})

const STRUCTURE = {
  new_remarks: [{ item_id: 'x1', what: 'Назвіть змінну зрозуміліше.' }],
} as unknown as ReviewStructureV1

// What the server has; a test changes it, and the page is to find out.
let attempts: PortalSubmissionListItem[]
let task: Partial<PortalMaterialItem>
const UNITS = { balance: 1530, reserved: 0, held: 0, available: 1530, difference: 0, next_expiry: null }
let units: typeof UNITS
const OUTLOOK = { reviews_left: null, warning: null, expiring_soon: null, paid_by: 'self', charging_enabled: false }
let outlook: typeof OUTLOOK
let policies: object

function course(): PortalMaterialTreeNode {
  const [last] = attempts
  const scored = attempts.filter((a) => a.score !== null).sort((a, b) => b.score! - a.score!)
  const overlay = {
    presentation: last?.presentation ?? null,
    last: last ? { score: last.score, verdict: last.verdict } : null,
    best: scored[0] ? { score: scored[0].score, verdict: scored[0].verdict } : null,
  }
  const item = (id: string, more: Partial<PortalMaterialItem>) =>
    ({
      id,
      label: `Крок ${id}`,
      source_type: 'text',
      order: 0,
      task_type: null,
      base: null,
      overlay: null,
      opened: true,
      ...more,
    }) as PortalMaterialItem
  const documents = [
    item('m1', { kind: 'material' }),
    item('h1', { kind: 'task', task_type: 'task', overlay, ...task }),
  ]
  const section = { order: 0, default_language: null, children: [] }
  return {
    ...section,
    id: 'r',
    title: 'Python Starter',
    default_language: 'ukr',
    documents: [],
    children: [{ ...section, id: 'n1', title: 'Вступ', documents }],
  }
}

type Answer = { status?: number; body: unknown }
const body = (of: unknown): Answer => ({ body: of })
const detailOf = (id: string) => ({
  ...attempts.find((a) => a.id === id)!,
  review_markdown: `Рецензія на ${id}`,
  structure: STRUCTURE,
  delta: null,
  own_feedback: null,
})
const ROUTES: [RegExp, (id: string) => Answer | Promise<Answer>][] = [
  [/^GET .*\/tasks\/\w+\/submissions$/, () => body(attempts)],
  [/^GET .*\/submissions\/(\w+)\/comments$/, () => body({ accepting_replies: true, threads: [] })],
  [/^GET .*\/submissions\/(\w+)$/, (id) => body(detailOf(id))],
  [/^GET .*\/courses\/r\/materials$/, () => body(course())],
  [/^GET .*\/materials\/\w+$/, () => body({ kind: 'external', url: 'https://example.com/x', slide_urls: null })],
  [/^GET .*\/languages$/, () => body({ items: [{ code: 'eng', name_native: 'English', name_en: 'English' }], total: 1 })],
  [/^GET .*\/submission-policy$/, () => body({ policies })],
  [/^GET .*\/me$/, () => body({ interface_language: null })],
  [/^GET .*\/billing\/outlook$/, () => body(outlook)],
  [
    /^GET .*\/test$/,
    () =>
      body({
        version: 'v1',
        accepting_answers: true,
        questions: [{ number: '1', text: 'Питання', options: [{ label: 'а', text: 'так' }] }],
      }),
  ],
  [
    /^POST .*\/estimate$/,
    () =>
      body({
        price_units: 0,
        available_units: 0,
        enough: true,
        missing_units: 0,
        charging_enabled: false,
        basis: 'typical',
        paid_by: 'self',
      }),
  ],
  [/^GET .*\/health$/, () => body({})],
  [/^GET .*\/portal\/courses$/, () => body([{ id: 'r', title: 'Python Starter' }])],
  [/^GET .*\/billing\/balance$/, () => body(units)],
  [/^GET .*\/billing\/packages$/, () => body({ packages: [], purchase: { open: false, reason: null } })],
  [/^GET .*\/billing\/statement/, () => body({ items: [], next_cursor: null })],
  [
    /^GET .*\/public\/numbers$/,
    () =>
      body({
        contract_version: 1,
        packages: [
          { id: 'p', units: 500, price_minor: 999, currency: 'EUR', validity_months: 6, tax_mode: 'exclusive' },
        ],
        review_cost: {
          homework: {
            status: 'ready',
            actual: { min: 44, typical: 72, max: 163 },
            smallest_package_reviews: { low: 2, typical: 4, high: 7 },
          },
        },
      }),
  ],
  [
    /^GET .*\/join\/.*key$/,
    () => body({ course_id: 'r', course_title: 'Курс', author_name: 'А', languages: ['ukr'], terms_version: 'v1' }),
  ],
  [/^POST .*submissions$/, () => body({ submission_id: 'new', status: 'received', duplicate: false })],
]
/** Stands before the routes: what a test wants answered otherwise. */
let instead: (request: string, signal?: AbortSignal | null) => Answer | Promise<Answer> | undefined
const asked: string[] = []
const times = (what: RegExp) => asked.filter((request) => what.test(request)).length
const LIST = /^GET .*\/tasks\/h1\/submissions$/
const REVIEW = /^GET .*\/submissions\/b$/
const REPLIES = /^GET .*\/submissions\/b\/comments$/
const SESSION_OVER = 'Сесія закінчилась — увійдіть знову.'
const COURSE = /^GET .*\/courses\/r\/materials$/

async function server(url: string, init: RequestInit = {}) {
  const request = `${init.method ?? 'GET'} ${url}`
  asked.push(request)
  let answer = instead(request, init.signal)
  for (const [route, give] of ROUTES) {
    const found = route.exec(request)
    if (found) answer ??= give(found[1]!)
  }
  const { status = 200, body: of } = (await answer) ?? { status: 404, body: null }
  return {
    ok: status < 400,
    status,
    headers: new Headers(),
    json: async () => {
      if (of instanceof Error) throw of // cut off in the middle
      return structuredClone(of)
    },
    text: async () => String(of),
  } as Response
}
/** No answer at all; the request ends only if the page itself gives it up, in Safari's words. */
const silence = (signal?: AbortSignal | null) =>
  new Promise<Answer>((_, reject) =>
    signal?.addEventListener('abort', () =>
      reject(new DOMException('Fetch is aborted', 'AbortError')),
    ),
  )
/** The server is away for these requests. */
const away = (what: RegExp) => (request: string) => {
  if (what.test(request)) throw new TypeError('Failed to fetch')
  return undefined
}
/** An answer given when the test says. */
function later() {
  let give!: (answer: Answer) => void
  const answer = new Promise<Answer>((resolve) => (give = resolve))
  return { answer, give: (of: Answer) => act(async () => give(of)) }
}

const pass = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms))
let visibility: DocumentVisibilityState
const turn = (to: DocumentVisibilityState) =>
  act(async () => {
    visibility = to
    document.dispatchEvent(new Event('visibilitychange'))
  })

const widthBefore = window.innerWidth
const PHONE = 390
const WIDE = 1280
async function openAt(address: string, width = WIDE) {
  window.innerWidth = width
  const router = createMemoryRouter([{ path: '*', element: <PortalApp /> }], {
    initialEntries: [address],
  })
  render(<RouterProvider router={router} />)
  for (let i = 0; i < 5; i++) await pass()
  return router
}

const open = (step = 'h1', width = WIDE) => openAt(`${LESSON}/${step}`, width)

const row = (id: string) => screen.getByText(`${id}.py`, { selector: 'li *' }).closest('li')!
const inList = (words: string) => {
  const list = screen.getByRole('button', { name: 'Оновити список спроб', hidden: true })
  return within(list.closest('section')!).queryByText(words)
}
const spoken = () =>
  screen.queryAllByRole('status', { hidden: true }).filter((el) => el.textContent === READY)
const file = () => screen.getByLabelText<HTMLInputElement>(/^(Вибрати файли|Додати ще файл)$/)
const choose = (name = 'next.py') =>
  fireEvent.change(file(), { target: { files: [new File(['print()'], name)] } })
const send = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Надіслати на перевірку' }))
  // The files are read before they go.
  for (let i = 0; i < 5; i++) await pass()
}
const refresh = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Оновити список спроб' }))
  await pass()
}
/** The next list shows the attempt with its outcome. */
const come = async (...now: PortalSubmissionListItem[]) => {
  attempts = now
  await pass(10 * SECOND)
  await pass()
}
const counter = () => screen.getAllByText(/^(Пройдено|Заняття пройдено)/)[0]!.textContent

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
  })
  localStorage.clear()
  window.scrollTo = vi.fn() as typeof window.scrollTo
  Element.prototype.scrollIntoView = vi.fn()
  attempts = []
  task = {}
  units = UNITS
  outlook = OUTLOOK
  policies = {}
  asked.length = 0
  instead = () => undefined
  visibility = 'visible'
  Object.defineProperty(document, 'visibilityState', { get: () => visibility, configurable: true })
  vi.stubGlobal('fetch', vi.fn(server))
  // By the same clock as the rest.
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    const limit = new AbortController()
    setTimeout(() => limit.abort(new DOMException('signal timed out', 'TimeoutError')), ms)
    return limit.signal
  })
  resetPortalLanguages()
  resetSubmissionPolicy()
  usePortalSession.getState().setSession({
    token: 'jwt',
    tenantId: T,
    studentId: '019edaa5-1111-7000-8000-000000000001',
    displayName: 'Олена',
  })
})
afterEach(() => {
  Reflect.deleteProperty(document, 'visibilityState')
  window.innerWidth = widthBefore
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('while a work is under review the list is read again', () => {
  it('every 10 seconds, after five minutes every 30', async () => {
    attempts = [attempt('b', 'in_progress'), attempt('a', 'reviewed')]
    await open()
    expect(times(LIST)).toBe(1)
    await pass(9 * SECOND)
    expect(times(LIST)).toBe(1)
    await pass(SECOND)
    expect(times(LIST)).toBe(2)
    await pass(5 * MINUTE - 10 * SECOND)
    expect(times(LIST)).toBe(31)
    await pass(29 * SECOND)
    expect(times(LIST)).toBe(31)
    await pass(SECOND)
    expect(times(LIST)).toBe(32)
    await pass(MINUTE)
    expect(times(LIST)).toBe(34)
  })

  it.each<[string, PortalSubmissionListItem[]]>([
    ['no attempts', []],
    ['every one has its outcome', [attempt('b', 'not_opened'), attempt('a', 'reviewed')]],
    ['one is held for units', [attempt('a', 'awaiting_funds')]],
  ])('not when %s', async (_, given) => {
    attempts = given
    await open()
    await pass(5 * MINUTE)
    expect(times(LIST)).toBe(1)
  })

  it('once more after the result has come, and no more', async () => {
    attempts = [attempt('b', 'in_progress')]
    await open()
    attempts = [attempt('b', 'reviewed')]
    await pass(10 * SECOND)
    expect(times(LIST)).toBe(2)
    await pass(10 * SECOND)
    await pass(5 * MINUTE)
    expect(times(LIST)).toBe(3)
    expect(times(COURSE)).toBe(2)
  })

  it('no more once the student is on another step', async () => {
    attempts = [attempt('b', 'in_progress')]
    const router = await open()
    await act(() => router.navigate(`${LESSON}/m1`))
    await pass(5 * MINUTE)
    expect(times(LIST)).toBe(1)
  })

  it('not in a hidden tab; at once when the student is back, and on as before', async () => {
    attempts = [attempt('b', 'in_progress')]
    await open()
    await turn('hidden')
    await pass(20 * MINUTE)
    expect(times(LIST)).toBe(1)
    await turn('visible')
    expect(times(LIST)).toBe(2)
    await pass(30 * SECOND)
    expect(times(LIST)).toBe(3)
  })

  it('hidden in the middle of a request: asked anew on return, and the late answer changes nothing', async () => {
    attempts = [attempt('b', 'in_progress')]
    await open()
    const stuck = later()
    instead = (request) => (LIST.test(request) ? stuck.answer : undefined)
    await pass(10 * SECOND)
    await turn('hidden')
    instead = () => undefined
    attempts = [attempt('b', 'reviewed')]
    await turn('visible')
    expect(row('b')).toHaveTextContent('88/100')
    await stuck.give(body([attempt('b', 'in_progress')]))
    expect(row('b')).toHaveTextContent('88/100')
    await pass(10 * SECOND)
    await pass(5 * MINUTE)
    expect(times(LIST)).toBe(4)
  })

  it('no answer and no failure: asked anew in a minute, and the late answer changes nothing', async () => {
    attempts = [attempt('b', 'in_progress')]
    await open()
    const lost = later()
    instead = (request) => (LIST.test(request) ? lost.answer : undefined)
    await pass(10 * SECOND)
    await pass(59 * SECOND)
    expect(times(LIST)).toBe(2)
    const old = attempts
    attempts = [attempt('b', 'reviewed')]
    instead = () => undefined
    await pass(SECOND)
    await pass()
    expect(times(LIST)).toBe(3)
    expect(row('b')).toHaveTextContent('88/100')
    await lost.give({ body: old })
    expect(row('b')).toHaveTextContent('88/100')
    await pass(10 * SECOND)
    expect(times(LIST)).toBe(4)
  })

  it('quietly: the rows stay as they are while the answer is awaited, and when there is none', async () => {
    attempts = [attempt('b', 'in_progress')]
    await open()
    const before = row('b')
    const slow = later()
    instead = (request) => (LIST.test(request) ? slow.answer : undefined)
    await pass(10 * SECOND)
    expect(times(LIST)).toBe(2)
    const same = () => {
      expect(row('b')).toBe(before)
      expect(screen.queryByText('Завантаження…')).toBeNull()
      expect(screen.queryByText('Не вдалося завантажити спроби.')).toBeNull()
      expect(screen.queryByTestId('service-status-banner')).toBeNull()
    }
    same()
    await slow.give({ status: 500, body: null })
    same()
    instead = (request) => {
      if (LIST.test(request)) throw new TypeError('Failed to fetch')
      return undefined
    }
    await pass(10 * SECOND)
    expect(times(LIST)).toBe(3)
    same()
    instead = () => undefined
    attempts = [attempt('b', 'reviewed')]
    await pass(10 * SECOND)
    expect(row('b')).toBe(before)
    expect(row('b')).toHaveTextContent('88/100')
  })

  it('the session is over by then: nothing is taken from the student until they ask for something', async () => {
    attempts = [attempt('b', 'in_progress')]
    const router = await open()
    choose()
    fireEvent.change(screen.getByLabelText('Коментар'), { target: { value: 'мій коментар' } })
    instead = () => ({ status: 401, body: null })
    await pass(10 * SECOND)
    expect(times(LIST)).toBe(2)
    expect(router.state.location.pathname).toBe(`${LESSON}/h1`)
    expect(usePortalSession.getState().token).toBe('jwt')
    expect(screen.getByText('next.py')).toBeVisible()
    expect(screen.getByLabelText('Коментар')).toHaveValue('мій коментар')
    await refresh()
    expect(usePortalSession.getState().token).toBeNull()
  })

  it('the session is over by then: it is said and spoken, and the list is asked for no more', async () => {
    attempts = [attempt('b', 'in_progress')]
    await open()
    choose()
    instead = () => ({ status: 401, body: null })
    await pass(10 * SECOND)
    await pass(10 * MINUTE)
    await turn('hidden')
    await turn('visible')
    expect(times(LIST)).toBe(2)
    expect(row('b')).toHaveTextContent('На перевірці')
    expect(screen.getByText('next.py')).toBeVisible()
    expect(screen.getByText(SESSION_OVER, { selector: '[role="status"] *' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: SESSION_OVER }))
    expect(usePortalSession.getState().token).toBeNull()
  })

  const REFUSED = 'Не вдалося завантажити спроби.'
  it.each([403, 404, 422])('the list is refused for good, %i: asked for no more, until "refresh"', async (status) => {
    attempts = [attempt('b', 'in_progress')]
    await open()
    instead = (request) => (LIST.test(request) ? { status, body: null } : undefined)
    await pass(10 * SECOND)
    expect(times(LIST)).toBe(2)
    await pass(10 * MINUTE)
    await turn('hidden')
    await turn('visible')
    expect(times(LIST)).toBe(2)
    expect(row('b')).toHaveTextContent('На перевірці')
    await refresh()
    expect(inList(REFUSED)).toBeVisible()
    await pass(10 * MINUTE)
    expect(times(LIST)).toBe(3)
    instead = () => undefined
    await refresh()
    expect(row('b')).toHaveTextContent('На перевірці')
    await come(attempt('b', 'reviewed'))
    expect(times(LIST)).toBe(5)
    expect(row('b')).toHaveTextContent('88/100')
  })

  it('a work sent, and the list with it refused for good: asked for once', async () => {
    await open()
    choose()
    await pass()
    instead = (request) => (LIST.test(request) ? { status: 404, body: null } : undefined)
    await send()
    await pass(10 * MINUTE)
    expect(times(LIST)).toBe(2)
    expect(inList(REFUSED)).toBeVisible()
  })

  it.each([429, 500, 503])('what may pass, %i: asked for again until it has', async (status) => {
    attempts = [attempt('b', 'in_progress')]
    await open()
    instead = (request) => (LIST.test(request) ? { status, body: null } : undefined)
    await pass(30 * SECOND)
    expect(times(LIST)).toBe(4)
    instead = () => undefined
    await come(attempt('b', 'reviewed'))
    expect(row('b')).toHaveTextContent('88/100')
  })

  it('the server is said to be away: an answer that came quietly says it is back, the page stays', async () => {
    attempts = [attempt('b', 'in_progress')]
    await open()
    choose()
    instead = (request) => {
      if (/^POST .*submissions$/.test(request)) throw new TypeError('Failed to fetch')
      return undefined
    }
    await send()
    const file = screen.getByText('next.py')
    expect(screen.getByTestId('service-status-banner')).toBeVisible()
    await pass(10 * SECOND)
    await pass()
    expect(times(LIST)).toBe(2)
    expect(times(/health$/)).toBe(0)
    expect(screen.queryByTestId('service-status-banner')).toBeNull()
    expect(file).toBeInTheDocument()
  })

  it('a work sent, and its list not read: it is asked for until it comes', async () => {
    await open()
    choose('new.py')
    await pass()
    attempts = [attempt('new', 'in_progress')]
    instead = (request) => (LIST.test(request) ? { status: 500, body: null } : undefined)
    await send()
    expect(inList('Не вдалося завантажити спроби.')).toBeVisible()
    instead = () => undefined
    await pass(10 * SECOND)
    expect(row('new')).toHaveTextContent('На перевірці')
    expect(inList('Не вдалося завантажити спроби.')).toBeNull()
  })

  it('a first list that comes only after a work is sent leaves the text in its place', async () => {
    const fail = (request: string) => (LIST.test(request) ? { status: 500, body: null } : undefined)
    instead = fail
    await open()
    choose('new.py')
    await pass()
    attempts = [attempt('new', 'in_progress')]
    await send()
    instead = () => undefined
    attempts = [attempt('new', 'reviewed')]
    await pass(10 * SECOND)
    expect(row('new')).toHaveTextContent('88/100')
    expect(screen.getByText('Відкрити / Завантажити')).toBeVisible()
  })

  it.each<[PortalPresentationState, boolean]>([
    ['in_progress', true],
    ['reviewed', false],
  ])('the first list came after a work was sent, on "refresh", and it is %s: still on the text — %s', async (state, stays) => {
    attempts = [attempt('a', 'reviewed', 60)]
    task = { overlay: null }
    instead = (request) => (LIST.test(request) ? { status: 500, body: null } : undefined)
    await open()
    choose('new.py')
    await pass()
    attempts = [attempt('new', state), attempt('a', 'reviewed', 60)]
    await send()
    instead = () => undefined
    await refresh()
    expect(row('new')).toBeVisible()
    const text = screen.getByText('Відкрити / Завантажити')
    if (stays) expect(text).toBeVisible()
    else expect(text).not.toBeVisible()
  })

  it('"refresh" while one is asked quietly: the answer to the student counts', async () => {
    attempts = [attempt('b', 'in_progress')]
    await open()
    const slow = later()
    instead = (request) => (LIST.test(request) ? slow.answer : undefined)
    await pass(10 * SECOND)
    instead = () => undefined
    attempts = [attempt('b', 'reviewed')]
    await refresh()
    await slow.give(body([attempt('b', 'in_progress')]))
    expect(row('b')).toHaveTextContent('88/100')
  })

  it('the price of a file that cannot be had: the file is not sent for it with every list', async () => {
    attempts = [attempt('b', 'in_progress')]
    await open()
    const price = /^POST .*estimate$/
    instead = (request) => (price.test(request) ? { status: 503, body: null } : undefined)
    choose()
    await pass()
    const before = times(price)
    const lists = async (n: number) => {
      for (let i = 0; i < n; i++) await pass(10 * SECOND)
    }
    await lists(1)
    expect(times(price)).toBe(before + 1)
    await lists(30)
    expect(times(LIST)).toBeGreaterThan(30)
    expect(times(price)).toBeGreaterThan(before + 3)
    expect(times(price)).toBeLessThan(before + 8)
    instead = () => undefined
    await lists(36)
    const had = times(price)
    await lists(60)
    expect(times(price)).toBe(had)
  })
})

describe('the price not had for long', () => {
  const price = /^POST .*estimate$/
  const noPrice: typeof instead = (request) =>
    price.test(request) ? { status: 503, body: null } : undefined
  const lists = async (n: number) => {
    for (let i = 0; i < n; i++) await pass(10 * SECOND)
  }

  it('had at last, and then not: asked for again with the next list', async () => {
    attempts = [attempt('c', 'in_progress'), attempt('b', 'in_progress')]
    await open()
    instead = noPrice
    choose()
    await lists(12)
    instead = () => undefined
    await lists(6)
    instead = noPrice
    attempts = [attempt('c', 'in_progress'), attempt('b', 'reviewed')]
    const before = times(price)
    await lists(4)
    expect(times(price)).toBeGreaterThanOrEqual(before + 2)
    expect(times(price)).toBeLessThan(before + 4)
  })

  it('another file: asked for again with the next list', async () => {
    attempts = [attempt('b', 'in_progress')]
    await open()
    instead = noPrice
    choose()
    await lists(20)
    choose('another.py')
    await pass()
    const before = times(price)
    await lists(1)
    expect(times(price)).toBe(before + 1)
  })

  it('the server is back: it is asked for at once', async () => {
    attempts = [attempt('b', 'in_progress')]
    await open()
    instead = noPrice
    choose()
    await lists(20)
    const before = times(price)
    instead = () => undefined
    act(() => useServiceStatus.getState().report('unreachable'))
    await act(async () => useServiceStatus.getState().recover())
    await pass(2 * SECOND)
    expect(times(price)).toBe(before + 1)
  })
})

describe('the result comes', () => {
  it.each([
    ['three columns', WIDE],
    ['two columns', 1024],
    ['a phone', PHONE],
  ])('%s: the attempt, the step and the counter say it, and the student is where they were', async (_, width) => {
    attempts = [attempt('b', 'in_progress')]
    await open('h1', width)
    expect(counter()).toBe('Пройдено 1 з 2 кроків')
    const text = screen.getByText('Відкрити / Завантажити')
    text.focus()
    vi.mocked(window.scrollTo).mockClear()
    await come(attempt('b', 'reviewed'))
    expect(row('b')).toHaveTextContent('88/100')
    expect(counter()).toBe('Заняття пройдено, вітаємо!')
    expect(times(COURSE)).toBe(2)
    expect(inList(READY)).toBeInTheDocument()
    expect(text).toBeVisible()
    expect(text).toHaveFocus()
    expect(window.scrollTo).not.toHaveBeenCalled()
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()
  })

  it('stands over the list and is spoken, on a phone with the list on another tab too', async () => {
    attempts = [attempt('b', 'in_progress')]
    await open('h1', PHONE)
    expect(spoken()).toEqual([])
    await come(attempt('b', 'reviewed'))
    const line = inList(READY)!
    expect(line).not.toBeVisible()
    expect(spoken()).toHaveLength(1)
    expect(spoken()[0]!.closest('[hidden]')).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: 'Здати' }))
    expect(line).toBeVisible()
    expect(line.compareDocumentPosition(row('b')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('the files, the comment and the language of the next work stay', async () => {
    attempts = [attempt('b', 'in_progress')]
    await open()
    choose()
    fireEvent.change(screen.getByLabelText('Коментар'), { target: { value: 'мій коментар' } })
    fireEvent.change(screen.getByLabelText('Мова рецензії'), { target: { value: 'eng' } })
    screen.getByLabelText('Коментар').focus()
    await come(attempt('b', 'reviewed'))
    expect(inList(READY)).toBeVisible()
    expect(screen.getByText('next.py')).toBeVisible()
    expect(screen.getByLabelText('Коментар')).toHaveValue('мій коментар')
    expect(screen.getByLabelText('Коментар')).toHaveFocus()
    expect(screen.getByLabelText('Мова рецензії')).toHaveValue('eng')
    expect(screen.getByRole('button', { name: 'Надіслати на перевірку' })).toBeEnabled()
  })

  it('the course with the new mark could not be read: nothing is said, and it is read with the next list', async () => {
    attempts = [attempt('b', 'in_progress')]
    await open()
    instead = (request) => {
      if (COURSE.test(request)) throw new TypeError('Failed to fetch')
      return undefined
    }
    await come(attempt('b', 'reviewed'))
    expect(inList(READY)).toBeVisible()
    expect(counter()).toBe('Пройдено 1 з 2 кроків')
    expect(screen.queryByTestId('service-status-banner')).toBeNull()
    instead = () => undefined
    await pass(10 * SECOND)
    await pass()
    expect(counter()).toBe('Заняття пройдено, вітаємо!')
  })

  it.each<[string, RegExp]>([
    ['the price of the next work', /estimate$/],
    ['its review', /submissions\/b$/],
    ['the replies to it', /submissions\/b\/comments$/],
  ])('%s, asked for because of it, could not be read: the files chosen stay', async (_, what) => {
    attempts = [attempt('b', 'in_progress')]
    await open()
    fireEvent.click(within(row('b')).getByRole('button'))
    choose()
    await pass()
    const page = screen.getByRole('main')
    const before = times(what)
    let failed = false
    instead = (request) => {
      if (failed || !what.test(request)) return undefined
      failed = true
      throw new TypeError('Failed to fetch')
    }
    await come(attempt('b', 'reviewed'))
    expect(failed).toBe(true)
    expect(screen.queryByTestId('service-status-banner')).toBeNull()
    await pass(10 * SECOND)
    await pass(10 * SECOND)
    await pass()
    expect(screen.getByRole('main')).toBe(page)
    expect(screen.getByText('next.py')).toBeVisible()
    expect(times(what)).toBeGreaterThan(before)
    expect(screen.getByText('Рецензія на b')).toBeVisible()
    expect(screen.getByText('Репліки до зауважень')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Надіслати на перевірку' })).toBeEnabled()
  })

  /** The attempt is open, its result comes, and the review itself is answered with ``answer``. */
  const unread = async (answer: () => Answer, what = REVIEW) => {
    attempts = [attempt('b', 'in_progress')]
    await open()
    fireEvent.click(within(row('b')).getByRole('button'))
    instead = (request) => (what.test(request) ? answer() : undefined)
    await come(attempt('b', 'reviewed'))
  }

  it('its review could not be read: asked for as the list is, and not in a hidden tab', async () => {
    await unread(() => ({ status: 503, body: null }))
    expect(screen.getByText('Не вдалося завантажити рецензію.')).toBeVisible()
    expect(times(REVIEW)).toBe(1)
    await pass(10 * SECOND)
    expect(times(REVIEW)).toBe(2)
    await turn('hidden')
    await pass(20 * MINUTE)
    expect(times(REVIEW)).toBe(2)
    instead = () => undefined
    await turn('visible')
    await pass()
    expect(times(REVIEW)).toBe(3)
    expect(screen.getByText('Рецензія на b')).toBeVisible()
    await pass(MINUTE)
    expect(times(REVIEW)).toBe(3)
  })

  it.each([403, 404, 422])('the server refuses its review, %i: asked for once', async (status) => {
    await unread(() => ({ status, body: null }))
    await pass(MINUTE)
    expect(times(REVIEW)).toBe(1)
    expect(screen.getByText('Не вдалося завантажити рецензію.')).toBeVisible()
  })

  it.each([
    ['its review is', REVIEW],
    ['the replies to it are', REPLIES],
  ])('the session is over when %s read: it is said in its place', async (_, what) => {
    await unread(() => ({ status: 401, body: null }), what)
    await pass()
    await pass(5 * SECOND)
    expect(times(what)).toBe(1)
    expect(screen.queryByText('Не вдалося завантажити рецензію.')).toBeNull()
    expect(usePortalSession.getState().token).toBe('jwt')
    fireEvent.click(screen.getByRole('button', { name: SESSION_OVER }))
    expect(usePortalSession.getState().token).toBeNull()
  })

  it('this very attempt is open: the review takes the place of the word that it is checked', async () => {
    attempts = [attempt('b', 'in_progress')]
    await open()
    fireEvent.click(within(row('b')).getByRole('button'))
    const words = screen.getByText(new RegExp(IN_REVIEW))
    expect(words).toBeVisible()
    const panel = words.closest('section')!
    expect(panel).toHaveFocus()
    await come(attempt('b', 'reviewed'))
    expect(within(panel).getByText('Рецензія на b')).toBeVisible()
    expect(within(panel).getByText('Зараховано: 88 зі 100')).toBeVisible()
    expect(screen.queryByText(new RegExp(IN_REVIEW))).toBeNull()
    expect(panel).toHaveFocus()
  })

  it('a reply begun to an earlier review stays', async () => {
    attempts = [attempt('b', 'in_progress'), attempt('a', 'reviewed', 60)]
    await open()
    fireEvent.click(within(row('a')).getByRole('button'))
    await pass()
    fireEvent.click(screen.getByRole('button', { name: 'Написати Ментору' }))
    const reply = screen.getByLabelText('Ваше запитання чи думка')
    fireEvent.change(reply, { target: { value: 'Я мав на увазі' } })
    await come(attempt('b', 'reviewed'), attempt('a', 'reviewed', 60))
    expect(inList(READY)).toBeVisible()
    expect(reply).toBeInTheDocument()
    expect(reply).toHaveValue('Я мав на увазі')
    expect(screen.getByText('Рецензія на a')).toBeVisible()
  })

  it.each<[PortalPresentationState, boolean]>([
    ['not_opened', true],
    ['not_an_attempt', true],
    ['awaiting_funds', false],
  ])('an outcome without a review, %s: said — %s', async (state, said) => {
    attempts = [attempt('b', 'in_progress')]
    await open()
    await come(attempt('b', state))
    expect(row('b')).not.toHaveTextContent('На перевірці')
    expect(inList(READY) !== null).toBe(said)
    expect(spoken()).toHaveLength(said ? 1 : 0)
  })

  it('reviewed before the page was opened: no news', async () => {
    attempts = [attempt('b', 'reviewed')]
    await open()
    await refresh()
    expect(inList(READY)).toBeNull()
    expect(spoken()).toEqual([])
  })

  it('sent from here and reviewed by the time the list is read: said', async () => {
    await open()
    choose('new.py')
    await pass()
    attempts = [attempt('new', 'reviewed')]
    await send()
    expect(row('new')).toHaveTextContent('88/100')
    expect(inList(READY)).toBeVisible()
  })

  it('two of them, one after another: the second is spoken too', async () => {
    attempts = [attempt('b', 'in_progress'), attempt('a', 'in_progress')]
    await open()
    await come(attempt('b', 'in_progress'), attempt('a', 'reviewed'))
    const first = spoken()[0]!.firstElementChild
    await come(attempt('b', 'reviewed'), attempt('a', 'reviewed'))
    expect(spoken()).toHaveLength(1)
    expect(spoken()[0]!.firstElementChild).not.toBe(first)
  })

  it.each<[string, () => unknown]>([
    ['the student opens an attempt', () => fireEvent.click(within(row('b')).getByRole('button'))],
    ['they press "refresh"', refresh],
    [
      'they send the next work',
      async () => {
        choose('new.py')
        await pass()
        attempts = [attempt('new', 'in_progress'), ...attempts]
        await send()
      },
    ],
  ])('the word goes when %s', async (_, what) => {
    attempts = [attempt('b', 'in_progress')]
    await open()
    await come(attempt('b', 'reviewed'))
    expect(inList(READY)).toBeVisible()
    await what()
    expect(inList(READY)).toBeNull()
    expect(spoken()).toEqual([])
  })
})

describe('a review that comes above the form', () => {
  const VIEW = 800
  const BEFORE = 100
  const AFTER = 500
  type Rect = { top: number; left?: number }
  const put = (el: Element, top: number, left: number, width: number, height: number) =>
    (el.getBoundingClientRect = () => new DOMRect(left, top, width, height))
  /**
   * The attempt is open, 100 px tall, its top at ``box``; the comment is written, its
   * field at ``field`` before the review comes and makes the attempt 400 px taller.
   */
  const comes = async (box: number, field: Rect, { writing = true, turned = false } = {}) => {
    const watched: [Element, () => void][] = []
    vi.stubGlobal(
      'ResizeObserver',
      class {
        private readonly seen: () => void
        constructor(seen: () => void) {
          this.seen = seen
        }
        observe(el: Element) {
          watched.push([el, this.seen])
        }
        disconnect() {}
      },
    )
    vi.stubGlobal('innerHeight', VIEW)
    const scrollBy = vi.fn()
    vi.stubGlobal('scrollBy', scrollBy)
    let height = BEFORE
    let width = 600
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => height)
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => width)
    attempts = [attempt('b', 'in_progress')]
    await open()
    fireEvent.click(within(row('b')).getByRole('button'))
    const comment = screen.getByLabelText('Коментар')
    if (writing) act(() => comment.focus())
    await come(attempt('b', 'reviewed'))
    expect(watched).toHaveLength(1)
    const [el, seen] = watched[0]!
    expect(el).toHaveTextContent('Рецензія на b')
    height = AFTER
    if (turned) width = 400
    const { top, left = 0 } = field
    put(el, box, 0, width, AFTER)
    put(el.closest('section')!, box - 50, 0, width, AFTER + 50)
    put(comment, left < width ? top + AFTER - BEFORE : top, left, 500, 80)
    seen()
    return scrollBy
  }
  afterEach(() => void vi.restoreAllMocks())

  it.each<[string, number, Rect, object]>([
    ['they write in the form', 200, { top: 350 }, {}],
    ['they write, the attempt partly out of sight', -50, { top: 100 }, {}],
    ['they have gone past the attempt', -300, { top: 900 }, { writing: false }],
  ])('%s: the page goes on by as much as has come', async (_, box, field, more) => {
    const scrollBy = await comes(box, field, more)
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: AFTER - BEFORE, behavior: 'instant' })
  })

  it.each<[string, number, Rect, object]>([
    ['they look at the attempt', 200, { top: 350 }, { writing: false }],
    ['they look at it, the field they wrote in below the screen', 200, { top: 900 }, {}],
    ['the form stands beside it', 200, { top: 720, left: 700 }, {}],
    ['the screen is turned', 200, { top: 350 }, { turned: true }],
  ])('%s: the page stays', async (_, box, field, more) => {
    expect(await comes(box, field, more)).not.toHaveBeenCalled()
  })

  it('the browser does not do the same on top of it, until the attempt is left', async () => {
    const anchoring = () => document.documentElement.style.overflowAnchor
    attempts = [attempt('b', 'in_progress'), attempt('a', 'reviewed', 60)]
    await open()
    fireEvent.click(within(row('b')).getByRole('button'))
    expect(anchoring()).toBe('none')
    fireEvent.click(within(row('a')).getByRole('button'))
    expect(anchoring()).toBe('')
  })
})

describe('the words while the work is checked', () => {
  it('right after it is sent, until its result', async () => {
    await open()
    choose('new.py')
    await pass()
    attempts = [attempt('new', 'in_progress')]
    await send()
    expect(screen.getByText(SENT)).toBeVisible()
    await pass(10 * SECOND)
    expect(screen.getByText(SENT)).toBeVisible()
    attempts = [attempt('new', 'reviewed')]
    await pass(10 * SECOND)
    expect(screen.queryByText(SENT)).toBeNull()
    expect(inList(READY)).toBeVisible()
  })

  it('a test answered with a file: for as long as it is checked', async () => {
    task = { task_type: 'test', test_form: false }
    await open()
    fireEvent.change(screen.getByLabelText('Файл рішення'), {
      target: { files: [new File(['1. а'], 'new.txt')] },
    })
    attempts = [attempt('new', 'in_progress')]
    fireEvent.click(screen.getByRole('button', { name: 'Надіслати' }))
    for (let i = 0; i < 5; i++) await pass()
    expect(row('new')).toHaveTextContent('На перевірці')
    expect(screen.getByText(SENT)).toBeVisible()
    attempts = [attempt('new', 'reviewed')]
    await pass(10 * SECOND)
    expect(screen.queryByText(SENT)).toBeNull()
  })

  it('a test: the same words, the result comes by itself, the next answers stay', async () => {
    task = { task_type: 'test', test_form: true }
    await open()
    fireEvent.click(screen.getByRole('checkbox', { name: 'а) так' }))
    attempts = [attempt('new', 'in_progress')]
    fireEvent.click(screen.getByRole('button', { name: 'Надіслати відповіді' }))
    await pass()
    expect(screen.getByText(SENT)).toBeVisible()
    fireEvent.click(within(row('new')).getByRole('button'))
    expect(screen.getByText(new RegExp(IN_REVIEW))).toBeVisible()
    const box = screen.getByRole('checkbox', { name: 'а) так' })
    fireEvent.click(box)
    attempts = [attempt('new', 'reviewed')]
    await pass(10 * SECOND)
    await pass()
    expect(row('new')).toHaveTextContent('88/100')
    expect(within(row('new')).getByText('Рецензія на new')).toBeVisible()
    expect(inList(READY)).toBeVisible()
    expect(box).toBeChecked()
    expect(counter()).toBe('Заняття пройдено, вітаємо!')
  })
})

describe('the server was away, and is back', () => {
  const banner = () => screen.queryByTestId('service-status-banner')
  /** The page looks for the server by itself every 15 seconds. */
  const comeBack = async (answers: typeof instead = () => undefined) => {
    expect(banner()).not.toBeNull()
    instead = answers
    await pass(16 * SECOND)
    await pass(2 * SECOND)
    for (let i = 0; i < 5; i++) await pass()
    expect(banner()).toBeNull()
  }

  it('a work not sent: the files, the comment, the language and the reason stay, the rest is read anew', async () => {
    attempts = [attempt('a', 'not_opened')]
    await open()
    choose()
    fireEvent.change(screen.getByLabelText('Коментар'), { target: { value: 'мій коментар' } })
    fireEvent.change(screen.getByLabelText('Мова рецензії'), { target: { value: 'eng' } })
    await pass()
    const page = screen.getByRole('main')
    instead = away(/^POST .*submissions$/)
    await send()
    const reason = screen.getByText(/^Не вдалося надіслати/)
    await comeBack()
    expect(screen.getByRole('main')).toBe(page)
    expect(reason).toBeVisible()
    expect(screen.getByText('next.py')).toBeVisible()
    expect(screen.getByLabelText('Коментар')).toHaveValue('мій коментар')
    expect(screen.getByLabelText('Мова рецензії')).toHaveValue('eng')
    expect(screen.getByRole('button', { name: 'Надіслати на перевірку' })).toBeEnabled()
    expect(times(LIST)).toBe(2)
    expect(times(COURSE)).toBe(2)
    await send()
    expect(times(/^POST .*submissions$/)).toBe(2)
  })

  it('a list not read: the files and the comment stay, the list is read', async () => {
    attempts = [attempt('a', 'not_opened')]
    await open()
    choose()
    fireEvent.change(screen.getByLabelText('Коментар'), { target: { value: 'мій коментар' } })
    await pass()
    const page = screen.getByRole('main')
    instead = away(/./)
    await refresh()
    expect(inList('Не вдалося завантажити спроби.')).toBeVisible()
    await comeBack()
    expect(screen.getByRole('main')).toBe(page)
    expect(screen.getByText('next.py')).toBeVisible()
    expect(screen.getByLabelText('Коментар')).toHaveValue('мій коментар')
    expect(inList('Не вдалося завантажити спроби.')).toBeNull()
    expect(row('a')).toBeVisible()
    await send()
    expect(times(/^POST .*submissions$/)).toBe(1)
  })

  it('read anew and not had: what was on the page stays', async () => {
    attempts = [attempt('a', 'not_opened')]
    await open()
    const line = row('a')
    act(() => useServiceStatus.getState().report('unreachable'))
    instead = (request) =>
      LIST.test(request) || COURSE.test(request) ? { status: 500, body: null } : undefined
    await pass(16 * SECOND)
    await pass(2 * SECOND)
    await pass()
    expect([times(LIST), times(COURSE)]).toEqual([2, 2])
    expect(line).toBeVisible()
    expect(screen.queryByText(/^Не вдалося завантажити/)).toBeNull()
  })

  it('a list that had no answer all the while, and has none now: said', async () => {
    instead = (request, signal) => (LIST.test(request) ? silence(signal) : undefined)
    await open()
    act(() => useServiceStatus.getState().report('unreachable'))
    await pass(14 * SECOND)
    instead = (request) => (LIST.test(request) ? { status: 500, body: null } : undefined)
    await pass(2 * SECOND)
    await pass(2 * SECOND)
    await pass()
    expect(times(LIST)).toBe(2)
    expect(inList('Не вдалося завантажити спроби.')).toBeVisible()
  })

  it('a list cut off in the middle: as one not read', async () => {
    attempts = [attempt('a', 'not_opened')]
    await open()
    instead = (request) => (LIST.test(request) ? body(new TypeError('network error')) : undefined)
    await refresh()
    expect(inList('Не вдалося завантажити спроби.')).toBeVisible()
    await comeBack()
    expect(row('a')).toBeVisible()
  })

  it('a work on its way all the while: it goes on, and its answer counts', async () => {
    await open()
    choose()
    await pass()
    const door = later()
    instead = (request) => (/^POST .*submissions$/.test(request) ? door.answer : undefined)
    await send()
    act(() => useServiceStatus.getState().report('unreachable'))
    await pass(16 * SECOND)
    await pass(2 * SECOND)
    expect(banner()).toBeNull()
    attempts = [attempt('new', 'in_progress')]
    await door.give(body({ submission_id: 'new', status: 'received', duplicate: false }))
    await pass()
    expect(times(/^POST .*submissions$/)).toBe(1)
    expect(screen.getByText(SENT)).toBeVisible()
    expect(row('new')).toHaveTextContent('На перевірці')
  })

  it('a work that did arrive, its answer lost on the way: the list shows it', async () => {
    await open()
    choose()
    await pass()
    attempts = [attempt('arrived', 'in_progress')]
    instead = away(/^POST .*submissions$/)
    await send()
    await comeBack()
    expect(row('arrived')).toHaveTextContent('На перевірці')
  })

  it('a reply not sent stays as it was written', async () => {
    attempts = [attempt('a', 'reviewed', 60)]
    await open()
    await pass()
    fireEvent.click(screen.getByRole('button', { name: 'Написати Ментору' }))
    const reply = screen.getByLabelText('Ваше запитання чи думка')
    fireEvent.change(reply, { target: { value: 'Я мав на увазі' } })
    instead = away(/^POST .*comments$/)
    fireEvent.submit(reply.closest('form')!)
    await pass()
    await comeBack()
    expect(reply).toBeInTheDocument()
    expect(reply).toHaveValue('Я мав на увазі')
  })

  it('the ticks of a test stay', async () => {
    task = { task_type: 'test', test_form: true }
    await open()
    const box = screen.getByRole('checkbox', { name: 'а) так' })
    fireEvent.click(box)
    instead = away(/^POST .*submissions$/)
    fireEvent.click(screen.getByRole('button', { name: 'Надіслати відповіді' }))
    await pass()
    await comeBack()
    expect(box).toBeInTheDocument()
    expect(box).toBeChecked()
  })

  it('a video that plays is not begun anew', async () => {
    instead = (request) =>
      /materials\/m1$/.test(request)
        ? body({ kind: 'file', url: 'https://files.example/a.mp4', slide_urls: null })
        : undefined
    task = { kind: 'material', source_type: 'video', task_type: null }
    await open('m1')
    const link = screen.getByRole('link', { name: 'Відкрити / Завантажити' })
    act(() => useServiceStatus.getState().report('unreachable'))
    await comeBack()
    expect(link).toBeInTheDocument()
    expect(times(/materials\/m1$/)).toBe(1)
  })

  // By then its address is known, and the storage it is in is away like the rest.
  it('the text of a material: not read, then read', async () => {
    const url = 'https://files.example/n.md'
    // The link lives for a while, and by the time the server is back may be no good.
    let link = 1
    const notes: typeof instead = (request) => {
      if (/materials\/m1$/.test(request)) return body({ kind: 'file', url: `${url}?${link}`, slide_urls: null })
      if (request.endsWith(`${url}?2`)) return body('Нотатки заняття')
      return request.includes(url) ? { status: 403, body: null } : undefined
    }
    instead = (request) => away(/n\.md\?1$/)(request) ?? notes(request)
    await open('m1')
    expect(screen.getByText('Не вдалося завантажити конспект.')).toBeVisible()
    act(() => useServiceStatus.getState().report('unreachable'))
    link = 2
    await comeBack(notes)
    expect(screen.getByText('Нотатки заняття')).toBeVisible()
    expect(screen.queryByText('Не вдалося завантажити конспект.')).toBeNull()
  })

  it.each<[string, Partial<PortalMaterialItem>, object, () => Element]>([
    [
      'a slide',
      { source_type: 'presentation' },
      { kind: 'slides', url: null, slide_urls: ['https://files.example/1', 'https://files.example/2'] },
      () => screen.getByRole('img', { name: 'Слайд 2' }),
    ],
    [
      'a recording',
      { source_type: 'video' },
      { kind: 'file', url: 'https://files.example/a.mp4', slide_urls: null },
      () => document.querySelector('video')!,
    ],
  ])('%s that did not come from the storage then is asked for anew, at the same place', async (_, kind, media, shown) => {
    task = { kind: 'material', task_type: null, ...kind }
    const stored: typeof instead = (request) => (/materials\/h1$/.test(request) ? body(media) : undefined)
    instead = stored
    await open('h1')
    const next = screen.queryByRole('button', { name: 'Далі' })
    if (next) fireEvent.click(next)
    const before = shown()
    fireEvent.error(before)
    act(() => useServiceStatus.getState().report('unreachable'))
    await comeBack(stored)
    expect(times(/materials\/h1$/)).toBe(2)
    expect(before).not.toBeInTheDocument()
    expect(shown()).toBeVisible()
  })

  it.each([
    ['of a material', 'has not come either: that one is asked for anew', { kind: 'material', task_type: null }, false],
    ['of a material', 'has come: nothing is', { kind: 'material', task_type: null }, true],
    // A task does not open over the whole screen, so the page is not drawn anew with it.
    ['of a task', 'has not come either: that one is asked for anew', {}, false],
    ['of a task', 'has come: nothing is', {}, true],
  ] as const)('a slide %s did not come, and the next, turned to as the server is back, %s', async (_, __, kind, came) => {
    task = { ...kind, source_type: 'presentation' }
    const urls = [1, 2, 3].map((n) => `https://files.example/${n}`)
    instead = (request, signal) => {
      if (/materials\/h1$/.test(request)) return body({ kind: 'slides', url: null, slide_urls: urls })
      return times(COURSE) > 1 && COURSE.test(request) ? silence(signal) : undefined
    }
    await open('h1')
    const turnTo = (n: number) => {
      fireEvent.click(screen.getByRole('button', { name: 'Далі' }))
      return screen.getByRole('img', { name: `Слайд ${n}` })
    }
    fireEvent.error(turnTo(2))
    act(() => useServiceStatus.getState().report('unreachable'))
    await pass(15 * SECOND)
    expect(banner()).toBeNull()
    const third = turnTo(3)
    if (came) fireEvent.load(third)
    else fireEvent.error(third)
    await pass(2 * SECOND)
    await pass()
    expect(times(/materials\/h1$/)).toBe(came ? 1 : 2)
    expect(screen.getByRole('img', { name: 'Слайд 3' })).toBeVisible()
  })

  it('what did come from the storage is left as it is', async () => {
    task = { kind: 'material', task_type: null, source_type: 'presentation' }
    const stored: typeof instead = (request) =>
      /materials\/h1$/.test(request)
        ? body({ kind: 'slides', url: null, slide_urls: ['https://files.example/1'] })
        : undefined
    instead = stored
    await open('h1')
    const slide = screen.getByRole('img', { name: 'Слайд 1' })
    act(() => useServiceStatus.getState().report('unreachable'))
    await comeBack(stored)
    expect(slide).toBeInTheDocument()
    expect(times(/materials\/h1$/)).toBe(1)
  })

  it('the card of an open course: not read, then read', async () => {
    usePortalSession.getState().clear()
    act(() => useServiceStatus.getState().recover()) // from another page, where all was well
    instead = away(/join\/.*key$/)
    await openAt(`/${T}/join/key`)
    const failed = 'Не вдалося завантажити курс. Спробуйте оновити сторінку.'
    expect(screen.getByText(failed)).toBeVisible()
    await comeBack()
    expect(screen.queryByText(failed)).toBeNull()
    expect(document.getElementById('join-login')).toBeVisible()
  })

  const REVIEWED = () => {
    attempts = [attempt('a', 'reviewed', 60)]
  }
  const RULES = () => {
    policies = { task: { max_bytes: 1000, accept: ['.py'], archive_only: false } }
  }
  const TEST = () => {
    task = { task_type: 'test', test_form: true }
  }
  const PAID = () => {
    outlook = { ...outlook, paid_by: 'author' }
  }
  const CHARGED = () => {
    outlook = { ...outlook, charging_enabled: true }
  }
  const NO_UNITS = () => {
    CHARGED()
    units = { ...units, balance: 0, available: 0 }
  }
  const shows = (words: string | RegExp) => () =>
    expect(screen.getAllByText(words)[0]).toBeVisible()
  it.each<[string, string, RegExp, () => void, () => void, string?]>([
    ['the material', `${LESSON}/m1`, /materials\/m1$/, () => undefined, shows('Відкрити / Завантажити'), 'Не вдалося завантажити матеріал.'],
    ['the attempts', `${LESSON}/h1`, LIST, REVIEWED, () => expect(row('a')).toBeVisible(), 'Не вдалося завантажити спроби.'],
    ['a review', `${LESSON}/h1`, /submissions\/a$/, REVIEWED, shows('Рецензія на a'), 'Не вдалося завантажити рецензію.'],
    ['the replies', `${LESSON}/h1`, /comments$/, REVIEWED, shows('Репліки до зауважень')],
    ['a test', `${LESSON}/h1`, /\/test$/, TEST, () => expect(screen.getByRole('checkbox', { name: 'а) так' })).toBeVisible(), 'Не вдалося завантажити тест. Оновіть сторінку.'],
    ['the languages', `${LESSON}/h1`, /languages$/, RULES, shows('English')],
    ['the languages of a test', `${LESSON}/h1`, /languages$/, TEST, shows('English')],
    ['the price', `${LESSON}/h1`, /estimate$/, () => undefined, () => undefined],
    ['the price of a test', `${LESSON}/h1`, /estimate$/, TEST, () => undefined],
    ['the rules of sending', `${LESSON}/h1`, /policy$/, () => undefined, () => undefined],
    ['who pays', `/${T}/courses/r`, /outlook$/, PAID, () => expect(screen.queryByRole('link', { name: 'Юніти' })).toBeNull()],
    ['the units, among my courses', `/${T}/home`, /balance$/, CHARGED, shows(/^Доступно 1.?530 юнітів/)],
    ['how long they last', `/${T}/home`, /outlook$/, CHARGED, shows(/^Доступно 1.?530 юнітів/)],
    ['what a review costs', `/${T}/home`, /(public\/numbers|portal\/courses)$/, NO_UNITS, shows(/^Перевірки робіт платні\. Одна перевірка зазвичай коштує 72 юніти/)],
    ['my courses', `/${T}/home`, /portal\/courses$/, () => undefined, shows('Python Starter'), 'Не вдалося завантажити курси.'],
    ['the spare address', `/${T}/home`, /\/me$/, () => undefined, () => expect(screen.queryByText('Не вдалося завантажити стан резервної пошти.')).toBeNull(), 'Не вдалося завантажити стан резервної пошти.'],
    ['the units', `/${T}/billing`, /billing\/(balance|packages|statement)/, () => undefined, () => expect(screen.getAllByText(/1.?530/)[0]).toBeVisible(), undefined],
  ])('not read then, read now: %s', async (_, address, what, before, after, failure) => {
    before()
    instead = away(what)
    await openAt(address)
    await pass()
    const asked = times(what)
    if (failure) expect(screen.getAllByText(failure)[0]).toBeVisible()
    instead = () => undefined
    // The answers of the others call the server back before the page looks for it.
    await pass(16 * SECOND)
    await pass(10 * SECOND)
    await pass(2 * SECOND)
    for (let i = 0; i < 5; i++) await pass()
    after()
    expect(times(what)).toBeGreaterThan(asked)
    if (failure) expect(screen.queryByText(failure)).toBeNull()
  })

  it.each<[string, () => Answer]>([
    ['out of order', () => ({ status: 502, body: null })],
    ['cut off', () => { throw new TypeError('Failed to fetch') }],
  ])('one address %s, the others answering: the page stays, and is read now and then', async (_, broken) => {
    attempts = [attempt('a', 'not_opened')]
    instead = (request) => (/languages$/.test(request) ? broken() : undefined)
    await open()
    choose()
    fireEvent.change(screen.getByLabelText('Коментар'), { target: { value: 'мій коментар' } })
    await pass()
    const page = screen.getByRole('main')
    const line = row('a')
    const file = screen.getByText('next.py')
    for (let i = 0; i < 12; i++) await pass(5 * SECOND)
    expect(screen.getByRole('main')).toBe(page)
    expect(row('a')).toBe(line)
    expect(file).toBeInTheDocument()
    expect(screen.getByLabelText('Коментар')).toHaveValue('мій коментар')
    expect(times(/languages$/)).toBeGreaterThan(2)
    expect(times(/languages$/)).toBeLessThan(6)
    // The longer it lasts, the less often.
    for (let i = 0; i < 12 * 30; i++) await pass(5 * SECOND)
    for (const what of [/languages$/, LIST, COURSE]) expect(times(what)).toBeLessThan(24)
    instead = () => undefined
    for (let i = 0; i < 12 * 3; i++) await pass(5 * SECOND)
    expect(screen.getByRole('option', { name: 'English' })).toBeInTheDocument()
    expect(screen.getByRole('main')).toBe(page)
  })

  it('away again and again, each time for long: read at once each time', async () => {
    attempts = [attempt('a', 'not_opened')]
    await open()
    for (let n = 1; n <= 4; n++) {
      instead = away(LIST)
      await refresh()
      await comeBack()
      expect(row('a')).toBeVisible()
      await pass(5 * MINUTE)
    }
  })

  it('the course itself: not read, then read', async () => {
    instead = (request) => (COURSE.test(request) ? { status: 502, body: null } : undefined)
    await openAt(`/${T}/courses/r`)
    await comeBack()
    expect(screen.getByRole('heading', { level: 1, name: 'Python Starter' })).toBeVisible()
  })

  it('what is typed on the page of an open course stays', async () => {
    usePortalSession.getState().clear()
    await openAt(`/${T}/join/key`)
    const login = document.getElementById('join-login')!
    fireEvent.change(login, { target: { value: 'olena' } })
    act(() => useServiceStatus.getState().report('unreachable'))
    await comeBack()
    expect(login).toBeInTheDocument()
    expect(login).toHaveValue('olena')
  })
})

describe('the server is slow', () => {
  const SLOW = 'Сервер відповідає довше, ніж звичайно. Зачекайте, будь ласка, ще трохи.'
  const TEST = () => {
    task = { task_type: 'test', test_form: true }
  }
  const NOTES = () => {
    const url = 'https://files.example/n.md'
    instead = (request, signal) =>
      /materials\/m1$/.test(request)
        ? body({ kind: 'file', url, slide_urls: null })
        : request.endsWith(url)
          ? silence(signal)
          : undefined
  }
  const quiet = (what: RegExp) => () => {
    instead = (request, signal) => (what.test(request) ? silence(signal) : undefined)
  }
  const both = (...all: (() => void)[]) => () => all.forEach((one) => one())

  it.each<[string, string, () => void, string]>([
    ['the course', `/${T}/courses/r`, quiet(COURSE), 'Не вдалося завантажити матеріали курсу.'],
    ['the lesson', `${LESSON}/m1`, quiet(COURSE), 'Не вдалося завантажити матеріали курсу.'],
    ['the attempts', `${LESSON}/h1`, quiet(LIST), 'Не вдалося завантажити спроби.'],
    ['the material', `${LESSON}/m1`, quiet(/materials\/m1$/), 'Не вдалося завантажити матеріал.'],
    ['the text of a material', `${LESSON}/m1`, NOTES, 'Не вдалося завантажити конспект.'],
    ['a test', `${LESSON}/h1`, both(TEST, quiet(/\/test$/)), 'Не вдалося завантажити тест. Оновіть сторінку.'],
  ])('%s: said after 10 seconds, given up after a minute', async (_, address, before, failure) => {
    before()
    await openAt(address)
    await pass(9 * SECOND)
    expect(screen.queryByText(SLOW)).toBeNull()
    await pass(SECOND)
    const said = screen.getByText(SLOW)
    expect(said).toBeVisible()
    expect(said).toHaveAttribute('role', 'status')
    await pass(49 * SECOND)
    expect(said).toBeVisible()
    await pass(SECOND)
    expect(screen.queryByText(SLOW)).toBeNull()
    expect(screen.getByText(failure)).toBeVisible()
    // A server silent for so long is away; the storage of the files is not it.
    expect(screen.queryByTestId('service-status-banner') === null).toBe(before === NOTES)
  })

  it('cut off in the middle of a reading, back after it was given up: read by itself', async () => {
    attempts = [attempt('a', 'not_opened')]
    await open()
    choose()
    await pass()
    instead = (_, signal) => silence(signal)
    await refresh()
    await pass(60 * SECOND)
    expect(inList('Не вдалося завантажити спроби.')).toBeVisible()
    await pass(10 * SECOND)
    instead = () => undefined
    await pass(6 * SECOND)
    await pass(2 * SECOND)
    for (let i = 0; i < 5; i++) await pass()
    expect(row('a')).toBeVisible()
    expect(screen.queryByTestId('service-status-banner')).toBeNull()
    expect(screen.getByText('next.py')).toBeVisible()
  })

  it('an answer after all: the word goes', async () => {
    const slow = later()
    instead = (request) => (COURSE.test(request) ? slow.answer : undefined)
    await openAt(`/${T}/courses/r`)
    await pass(30 * SECOND)
    expect(screen.getByText(SLOW)).toBeVisible()
    await slow.give(body(course()))
    expect(screen.queryByText(SLOW)).toBeNull()
    expect(screen.getByRole('heading', { level: 1, name: 'Python Starter' })).toBeVisible()
  })

  it.each<[string, () => void, () => Promise<void>, RegExp]>([
    [
      'a work',
      () => undefined,
      async () => {
        choose()
        await send()
      },
      /^POST .*submissions$/,
    ],
    [
      'the answers of a test',
      TEST,
      async () => {
        fireEvent.click(screen.getByRole('checkbox', { name: 'а) так' }))
        fireEvent.click(screen.getByRole('button', { name: 'Надіслати відповіді' }))
        await pass()
      },
      /^POST .*test-submissions$/,
    ],
    [
      'a reply',
      () => {
        attempts = [attempt('a', 'reviewed', 60)]
      },
      async () => {
        await pass()
        fireEvent.click(screen.getByRole('button', { name: 'Написати Ментору' }))
        const reply = screen.getByLabelText('Ваше запитання чи думка')
        fireEvent.change(reply, { target: { value: 'Чому?' } })
        fireEvent.submit(reply.closest('form')!)
        await pass()
      },
      /^POST .*comments$/,
    ],
  ])('%s on its way is never given up', async (_, before, sendIt, what) => {
    before()
    await open()
    let over = false
    instead = (request, signal) => {
      if (!what.test(request)) return undefined
      return silence(signal).finally(() => (over = true))
    }
    await sendIt()
    expect(times(what)).toBe(1)
    await pass(30 * MINUTE)
    expect(over).toBe(false)
    expect(times(what)).toBe(1)
  })
})

describe('the words agreed on for the waiting', () => {
  it.each<[MessageKey, string, string]>([
    [
      'portal.submit.sent',
      SENT,
      'Your work has been sent. A review usually takes a few minutes, or a little longer when there is a lot of work, possibly up to a few dozen minutes. The result will appear here by itself; you can close the page.',
    ],
    [
      'portal.state.phrase.inProgress',
      IN_REVIEW,
      'Your work is being reviewed. It usually takes a few minutes, or a little longer when there is a lot of work. The result will appear here by itself; you can close the page.',
    ],
    ['portal.attempts.ready', READY, 'The result is ready.'],
    [
      'portal.common.slow',
      'Сервер відповідає довше, ніж звичайно. Зачекайте, будь ласка, ще трохи.',
      'The server is taking longer than usual to answer. Please wait a little longer.',
    ],
    ['portal.youtube.continues', 'Продовжиться з 4:12.', 'It will continue from 4:12.'],
    ['portal.youtube.fromStart', 'Почати спочатку', 'Start from the beginning'],
  ])('%s', (key, uk, en) => {
    expect([translate('uk', key, { time: '4:12' }), translate('en', key, { time: '4:12' })]).toEqual([uk, en])
  })
})
