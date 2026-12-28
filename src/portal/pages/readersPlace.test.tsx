import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import type { PortalMaterialItem, PortalMaterialTreeNode } from '../types'

// The reader's place after a reload and after the browser's "back": through
// the portal's real router and the history of jsdom. jsdom lays nothing out,
// so the page here has a height the test sets, and scrolls like a real one:
// no further than its end.

const api = vi.hoisted(() => ({
  me: vi.fn(),
  courses: vi.fn(),
  courseMaterials: vi.fn(),
  material: vi.fn(),
  submissions: vi.fn(),
  billingOutlook: vi.fn(),
}))
vi.mock('../api/portalClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/portalClient')>()
  return { ...actual, portalApi: { ...actual.portalApi, ...api } }
})

import { PortalApp } from '../App'
import { PortalApiError } from '../api/portalClient'
import { usePortalSession } from '../stores/session'
import { nameEntry } from '../stores/place'

const T = '019eda80-67ea-7060-b4c4-9dc85761690e'
const COURSE = `/${T}/courses/r`
const LESSON = `${COURSE}/lessons/n1`

const material = (id: string, label: string, source_type = 'text') =>
  ({
    id,
    kind: 'material',
    label,
    source_type,
    order: 0,
    task_type: null,
    base: null,
    overlay: null,
  }) as PortalMaterialItem

const section = (
  id: string,
  title: string,
  documents: PortalMaterialItem[],
  children: PortalMaterialTreeNode[] = [],
): PortalMaterialTreeNode => ({ id, title, order: 0, default_language: null, documents, children })

const TREE = section('r', 'Python Starter', [], [
  section(
    'n1',
    'Вступ',
    [material('m1', 'Конспект'), material('m2', 'Слайди', 'presentation'), material('m3', 'Довідник')],
    [section('n1a', 'Для допитливих', [material('m4', 'Додаток')])],
  ),
  section('n2', 'Цикли', [material('m5', 'Цикл for')]),
])
const SLIDES = Array.from({ length: 12 }, (_, i) => `https://slides.example/${i + 1}.webp`)

// ── A page with a height ──────────────────────────────────────────────────
const VIEW = 800
const LONG = 6000
let height = VIEW
let y = 0
let observers: (() => void)[] = []
const scrollTo = vi.fn()

const move = (to: number) => {
  const next = Math.max(0, Math.min(to, height - VIEW))
  if (next === y) return
  y = next
  // As in a browser, the event comes after the call that scrolled.
  queueMicrotask(() => window.dispatchEvent(new Event('scroll')))
}
/** The content came, or a picture in it: the page is of another height now. */
const grow = (to: number) =>
  act(async () => {
    height = to
    y = Math.max(0, Math.min(y, height - VIEW))
    observers.forEach((seen) => seen())
  })
const byHand = (to: number) => act(async () => move(to))

class FakeResizeObserver {
  private readonly seen: () => void
  constructor(seen: () => void) {
    this.seen = seen
  }
  observe() {
    observers.push(this.seen)
    this.seen()
  }
  disconnect() {
    observers = observers.filter((seen) => seen !== this.seen)
  }
}

// ── A tab ─────────────────────────────────────────────────────────────────
/** What main.tsx does. The page is as short as its "loading" at first. */
function load() {
  height = VIEW
  y = 0
  nameEntry()
  render(
    <BrowserRouter>
      <PortalApp />
    </BrowserRouter>,
  )
}
/** The address typed, or opened in a new tab: an entry of its own, without a state. */
function open(address: string) {
  window.history.pushState(null, '', address)
  load()
}
/** The document is gone as it was: React does not get to clean up after it. */
function gone() {
  const kept = { ...sessionStorage }
  cleanup()
  sessionStorage.clear()
  Object.entries(kept).forEach(([key, value]) => sessionStorage.setItem(key, value))
}
function reload() {
  window.dispatchEvent(new Event('pagehide'))
  gone()
  load()
}
const go = (step: 'back' | 'forward' | number) =>
  act(async () => {
    const arrived = new Promise((done) => window.addEventListener('popstate', done, { once: true }))
    // The entry the reader comes to is shown as short as a page being loaded.
    window.addEventListener('popstate', () => (height = VIEW), { once: true })
    window.history.go(step === 'back' ? -1 : step === 'forward' ? 1 : step)
    await arrived
  })

const title = (name: string) => screen.findByRole('heading', { level: 2, name })
const focused = (name: string) =>
  waitFor(() => expect(screen.getByRole('heading', { level: 2, name })).toHaveFocus())
const link = (name: RegExp | string) => screen.getAllByRole('link', { name })[0]!

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  observers = []
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockImplementation(() => height)
  vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => y)
  Object.defineProperty(window, 'innerHeight', { value: VIEW, configurable: true })
  scrollTo.mockReset()
  scrollTo.mockImplementation(({ top }: { top: number }) => move(top))
  window.scrollTo = scrollTo as typeof window.scrollTo
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    if (!this.open) return
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
  Element.prototype.scrollIntoView = vi.fn()
  for (const mock of Object.values(api)) mock.mockReset()
  api.me.mockResolvedValue({ interface_language: null })
  api.courseMaterials.mockResolvedValue(TREE)
  api.material.mockImplementation((id: string) =>
    Promise.resolve(
      id === 'm2'
        ? { kind: 'slides', url: null, slide_urls: SLIDES }
        : { kind: 'external', url: `https://example.com/${id}`, slide_urls: null },
    ),
  )
  api.submissions.mockResolvedValue([])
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
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const readTo = async (place: number) => {
  await grow(LONG)
  await byHand(place)
  expect(y).toBe(place)
}

describe('the place in the text of a step', () => {
  it('a reload brings the reader back once the text is there, the focus left alone', async () => {
    open(`${LESSON}/m1`)
    await focused('Конспект')
    await readTo(2000)
    reload()
    await title('Конспект')
    // Nothing to scroll yet: the page waits at its top, not at its end.
    await grow(1500)
    expect(y).toBe(0)
    await grow(LONG)
    expect(y).toBe(2000)
    expect(document.body).toHaveFocus()
  })

  it('a tab the browser threw away while hidden comes back the same', async () => {
    open(`${LESSON}/m1`)
    await title('Конспект')
    await readTo(2000)
    document.dispatchEvent(new Event('visibilitychange'))
    gone()
    load()
    await title('Конспект')
    await grow(LONG)
    expect(y).toBe(2000)
  })

  it('back and forward: each step where it was left', async () => {
    open(`${LESSON}/m1`)
    await title('Конспект')
    await readTo(1500)
    fireEvent.click(link(/^Далі: /))
    await title('Слайди')
    expect(y).toBe(0)
    await readTo(300)
    await go('back')
    await title('Конспект')
    await grow(LONG)
    expect(y).toBe(1500)
    expect(document.body).toHaveFocus()
    await go('forward')
    await title('Слайди')
    await grow(LONG)
    expect(y).toBe(300)
  })

  it('a link opens a step at its beginning, one already read too', async () => {
    open(`${LESSON}/m1`)
    await title('Конспект')
    await readTo(1500)
    fireEvent.click(link(/^Далі: /))
    await title('Слайди')
    await readTo(900)
    fireEvent.click(link('Назад'))
    await focused('Конспект')
    await grow(LONG)
    expect(y).toBe(0)
  })

  it('the same address in a new tab opens at the beginning, a copied storage aside', async () => {
    open(`${LESSON}/m1`)
    await title('Конспект')
    await readTo(1500)
    window.dispatchEvent(new Event('pagehide'))
    gone()
    open(`${LESSON}/m1`)
    await focused('Конспект')
    await grow(LONG)
    expect(y).toBe(0)
  })

  it('a reader who scrolls before the text has come is left where they are', async () => {
    open(`${LESSON}/m1`)
    await title('Конспект')
    await readTo(2000)
    reload()
    await title('Конспект')
    await grow(1500)
    await byHand(100)
    await grow(LONG)
    expect(y).toBe(100)
    // And that is the place kept from now on.
    reload()
    await title('Конспект')
    await grow(LONG)
    expect(y).toBe(100)
  })

  it('a diagram that comes later does not carry the reader away; their own hand does', async () => {
    open(`${LESSON}/m1`)
    await title('Конспект')
    await readTo(2000)
    reload()
    await title('Конспект')
    await grow(4000)
    expect(y).toBe(2000)
    // The browser keeps the lines in view when something above them grows.
    y = 2400
    await grow(LONG)
    expect(y).toBe(2000)
    await byHand(2100)
    await grow(LONG + 500)
    expect(y).toBe(2100)
  })

  it('a text that became shorter: as near as it goes', async () => {
    open(`${LESSON}/m1`)
    await title('Конспект')
    await readTo(2000)
    reload()
    await title('Конспект')
    vi.useFakeTimers()
    await grow(1700)
    // More of it may be on the way.
    await act(() => vi.advanceTimersByTimeAsync(500))
    expect(y).toBe(0)
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(y).toBe(900)
  })

  // Everything the page of a step waits for, one after another.
  const notes = vi.fn()
  const NOTES = { kind: 'file', url: 'https://files.example/notes.md' }
  const ANSWERS: [string, ReturnType<typeof vi.fn>, () => unknown][] = [
    ['the course', api.courseMaterials, () => TREE],
    ['the material', api.material, () => NOTES],
    ['its text', notes, () => new Response('Слова конспекту')],
  ]
  const readNotes = async () => {
    vi.stubGlobal('fetch', notes.mockReset().mockImplementation(async () => new Response('Слова конспекту')))
    api.material.mockResolvedValue(NOTES)
    open(`${LESSON}/m1`)
    await screen.findByText('Слова конспекту')
    await readTo(2000)
  }

  it.each(ANSWERS)('while %s is on its way the page waits at its top', async (_, request, answer) => {
    await readNotes()
    let come: () => void = () => undefined
    request.mockReturnValue(new Promise((resolve) => (come = () => resolve(answer()))))
    reload()
    vi.useFakeTimers()
    // A phone: the footer lies under a whole screen of "loading".
    await grow(1100)
    await act(() => vi.advanceTimersByTimeAsync(5000))
    expect(y).toBe(0)
    await act(async () => come())
    await grow(LONG)
    expect(y).toBe(2000)
  })

  it.each([
    ...ANSWERS.map(([name, request]) => [name, request, new Error('offline')] as const),
    ['the course, not the student’s any more,', api.courseMaterials, new PortalApiError(404, '')] as const,
  ])('%s did not come: the word about it stays in sight', async (_, request, error) => {
    await readNotes()
    request.mockRejectedValue(error)
    reload()
    await screen.findByText(/^(Не вдалося|Курс не знайдено)/)
    vi.useFakeTimers()
    await grow(1100)
    await act(() => vi.advanceTimersByTimeAsync(5000))
    expect(y).toBe(0)
  })

  it('a text that came late and became shorter than the word "loading": as near as it goes', async () => {
    open(`${LESSON}/m1`)
    await title('Конспект')
    await readTo(2000)
    let come: () => void = () => undefined
    api.material.mockReturnValue(
      new Promise((resolve) => (come = () => resolve({ kind: 'external', url: 'https://example.com/m1' }))),
    )
    reload()
    await title('Конспект')
    vi.useFakeTimers()
    await grow(1100)
    await act(() => vi.advanceTimersByTimeAsync(3000))
    // The page is as tall as it was: nothing says by its height that the text is here.
    await act(async () => come())
    expect(y).toBe(0)
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(y).toBe(300)
  })

  it('two visits of one step in the history: each has its place', async () => {
    open(`${LESSON}/m1`)
    await title('Конспект')
    await readTo(1500)
    fireEvent.click(link(/^Далі: /))
    await title('Слайди')
    fireEvent.click(link('Назад'))
    await title('Конспект')
    await readTo(400)
    await go(-2)
    await grow(LONG)
    expect(y).toBe(1500)
    await go(2)
    await grow(LONG)
    expect(y).toBe(400)
  })

  it('the step already open, pressed in the list beside it, stays where it is read', async () => {
    open(`${LESSON}/m1`)
    await title('Конспект')
    await readTo(1500)
    fireEvent.click(screen.getByRole('link', { current: 'step' }))
    await act(async () => undefined)
    expect(y).toBe(1500)
    reload()
    await title('Конспект')
    await grow(LONG)
    expect(y).toBe(1500)
  })

  it('the list of steps opened, closed and reloaded is the same step: nothing in it begins anew', async () => {
    open(`${LESSON}/m1`)
    const step = await title('Конспект')
    fireEvent.click(screen.getByRole('button', { name: 'Усі 4 кроки заняття' }))
    await screen.findByRole('dialog', { name: 'Кроки заняття' })
    for (const way of ['back', 'forward', 'back', 'forward'] as const) await go(way)
    expect(await title('Конспект')).toBe(step)
    reload()
    const again = await title('Конспект')
    await go('back')
    expect(await title('Конспект')).toBe(again)
  })

  it('the place is kept on after the list of steps was closed', async () => {
    open(`${LESSON}/m1`)
    await title('Конспект')
    await readTo(2000)
    fireEvent.click(screen.getByRole('button', { name: 'Усі 4 кроки заняття' }))
    await screen.findByRole('dialog', { name: 'Кроки заняття' })
    await go('back')
    await readTo(2600)
    // Opened again by "forward", over the page as it stands now.
    scrollTo.mockClear()
    const arrived = new Promise((done) => window.addEventListener('popstate', done, { once: true }))
    await act(async () => {
      window.history.forward()
      await arrived
    })
    await screen.findByRole('dialog', { name: 'Кроки заняття' })
    expect(scrollTo).not.toHaveBeenCalled()
    expect(y).toBe(2600)
    reload()
    await title('Конспект')
    await grow(LONG)
    expect(y).toBe(2600)
  })

  it('the list of steps opened and closed with "back" moves nothing, a reload under it neither', async () => {
    open(`${LESSON}/m1`)
    await title('Конспект')
    await readTo(2000)
    scrollTo.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Усі 4 кроки заняття' }))
    await screen.findByRole('dialog', { name: 'Кроки заняття' })
    reload()
    await screen.findByRole('dialog', { name: 'Кроки заняття' })
    await grow(LONG)
    expect(y).toBe(2000)
    scrollTo.mockClear()
    await go('back')
    await grow(LONG)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(y).toBe(2000)
    reload()
    await title('Конспект')
    await grow(LONG)
    expect(y).toBe(2000)
  })
})

describe('the slide', () => {
  const shown = (n: number, of = 12) => screen.findByText(`${n} / ${of}`)
  const turn = (times: number) => {
    for (let i = 0; i < times; i++) fireEvent.click(screen.getByRole('button', { name: 'Далі' }))
  }

  it('is the same after a reload and after "back", the first by a link', async () => {
    open(`${LESSON}/m2`)
    await shown(1)
    turn(3)
    await shown(4)
    reload()
    await shown(4)
    fireEvent.click(link(/^Далі: /))
    await title('Довідник')
    await go('back')
    await shown(4)
    fireEvent.click(link(/^Далі: /))
    await title('Довідник')
    fireEvent.click(link('Назад'))
    await shown(1)
  })

  it('two visits of one presentation in the history: each has its slide', async () => {
    open(`${LESSON}/m2`)
    await shown(1)
    turn(3)
    await shown(4)
    fireEvent.click(link(/^Далі: /))
    await title('Довідник')
    fireEvent.click(link('Назад'))
    await shown(1)
    turn(1)
    await shown(2)
    await go(-2)
    await shown(4)
    await go(2)
    await shown(2)
  })

  it('that is no longer there → the first', async () => {
    open(`${LESSON}/m2`)
    await shown(1)
    turn(5)
    await shown(6)
    api.material.mockResolvedValue({ kind: 'slides', url: null, slide_urls: SLIDES.slice(0, 3) })
    reload()
    await shown(1, 3)
  })
})

describe('the course page', () => {
  const lesson = (name: string) => screen.findByRole('button', { name })

  it('back in the browser: the same lessons unfolded, the same place', async () => {
    open(COURSE)
    fireEvent.click(await lesson('Вступ 4 кроки'))
    fireEvent.click(screen.getByRole('button', { name: 'Для допитливих' }))
    await readTo(500)
    fireEvent.click(link('Конспект'))
    await title('Конспект')
    await go('back')
    expect(await lesson('Вступ 4 кроки')).toHaveAttribute('aria-expanded', 'true')
    expect(await lesson('Цикли 1 крок')).toHaveAttribute('aria-expanded', 'false')
    // A section inside it that the reader folded is folded still.
    expect(await lesson('Для допитливих')).toHaveAttribute('aria-expanded', 'false')
    await grow(LONG)
    expect(y).toBe(500)
    reload()
    expect(await lesson('Вступ 4 кроки')).toHaveAttribute('aria-expanded', 'true')
    await grow(LONG)
    expect(y).toBe(500)
  })

  it.each([
    ['a press', fireEvent.pointerDown],
    ['a key', fireEvent.keyDown],
  ])('come back to and then worked on with %s: folding does not pull the page away', async (_, press) => {
    open(COURSE)
    fireEvent.click(await lesson('Вступ 4 кроки'))
    await grow(1400)
    await byHand(500)
    reload()
    await lesson('Вступ 4 кроки')
    // A tap while the page is loading is not yet work on it.
    press(document.body)
    await grow(1400)
    expect(y).toBe(500)
    press(await lesson('Вступ 4 кроки'))
    fireEvent.click(await lesson('Вступ 4 кроки'))
    await grow(1000)
    expect(y).toBe(200)
    fireEvent.click(await lesson('Цикли 1 крок'))
    await grow(1400)
    expect(y).toBe(200)
  })

  it('left with "back": the place of the page shown next is not taken for its own', async () => {
    api.courses.mockResolvedValue([{ id: 'r', title: 'Python Starter' }])
    open(`/${T}/home`)
    fireEvent.click(await screen.findByRole('button', { name: /Python Starter/ }))
    await lesson('Вступ 4 кроки')
    await readTo(500)
    // The browser scrolls to where the home page was while the course is shown still.
    const early = () => {
      y = 40
      window.dispatchEvent(new Event('scroll'))
    }
    window.addEventListener('popstate', early, { once: true })
    expect(window.history.scrollRestoration).toBe('manual')
    await go('back')
    expect(screen.queryByRole('button', { name: 'Вступ 4 кроки' })).toBeNull()
    // The other pages are left to the browser, as they were.
    expect(window.history.scrollRestoration).toBe('auto')
    await go('forward')
    await lesson('Вступ 4 кроки')
    await grow(LONG)
    expect(y).toBe(500)
  })

  it('by a link: the lessons are unfolded as they were, the page at its top', async () => {
    open(COURSE)
    fireEvent.click(await lesson('Вступ 4 кроки'))
    fireEvent.click(await lesson('Цикли 1 крок'))
    fireEvent.click(await lesson('Цикли 1 крок'))
    await readTo(500)
    fireEvent.click(link('Конспект'))
    await title('Конспект')
    await readTo(700)
    fireEvent.click(link('Python Starter, усі заняття'))
    expect(await lesson('Вступ 4 кроки')).toHaveAttribute('aria-expanded', 'true')
    expect(await lesson('Цикли 1 крок')).toHaveAttribute('aria-expanded', 'false')
    await grow(LONG)
    expect(y).toBe(0)
  })
})

describe('what is kept', () => {
  it('is gone with the session, and nothing is written after it', async () => {
    open(COURSE)
    fireEvent.click(await screen.findByRole('button', { name: 'Вступ 4 кроки' }))
    await readTo(500)
    fireEvent.click(link('Конспект'))
    await title('Конспект')
    expect(sessionStorage).toHaveLength(1)
    // Signing out and an answer 401 both end the session here.
    await act(async () => usePortalSession.getState().clear())
    window.dispatchEvent(new Event('pagehide'))
    cleanup()
    expect(sessionStorage).toHaveLength(0)
  })

  it.each([
    ['not JSON', 'x{'],
    ['nothing', 'null'],
    ['another shape', '{"places":3,"switched":{"n1":1}}'],
    ['a broken place', '{"places":{"KEY":{"y":"far","slide":-4}},"switched":[7]}'],
  ])('a record that is %s: a step opens at its beginning, a course folded', async (_, record) => {
    open(`${LESSON}/m2`)
    await screen.findByText('1 / 12')
    window.dispatchEvent(new Event('pagehide'))
    gone()
    const [name] = Object.keys(sessionStorage)
    const { key } = window.history.state as { key: string }
    sessionStorage.setItem(name!, record.replace('KEY', key))
    load()
    await focused('Слайди')
    await screen.findByText('1 / 12')
    await grow(LONG)
    expect(y).toBe(0)
    sessionStorage.setItem(name!, record)
    fireEvent.click(link('Python Starter, усі заняття'))
    expect(await screen.findByRole('button', { name: 'Вступ 4 кроки' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
  })

  it('without a storage to keep it in the pages work as before', async () => {
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })
    open(COURSE)
    fireEvent.click(await screen.findByRole('button', { name: 'Вступ 4 кроки' }))
    fireEvent.click(link('Конспект'))
    await focused('Конспект')
    await readTo(1500)
    await go('back')
    expect(await screen.findByRole('button', { name: 'Вступ 4 кроки' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    await act(async () => usePortalSession.getState().clear())
  })
})
