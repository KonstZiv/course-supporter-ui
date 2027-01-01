import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import type { PortalMaterialItem, PortalMaterialTreeNode, PortalMediaResponse } from '../types'

// The material of a step over the whole screen, through the portal's real router
// and the history of jsdom. jsdom has no full screen of its own: a test gives it
// one, or leaves the window to be all there is, as on an iPhone. How it looks, and
// that a player really goes on, is checked in a browser.

const api = vi.hoisted(() => ({
  me: vi.fn(),
  courseMaterials: vi.fn(),
  material: vi.fn(),
  submissions: vi.fn(),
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
import { usePortalSession } from '../stores/session'
import { nameEntry } from '../stores/place'

const T = '019eda80-67ea-7060-b4c4-9dc85761690e'
const LESSON = `/${T}/courses/r/lessons/n1`

const material = (
  id: string,
  source_type: string,
  more: Partial<PortalMaterialItem> = {},
): PortalMaterialItem =>
  ({
    id,
    kind: 'material',
    label: `Крок ${id}`,
    source_type,
    order: 0,
    task_type: null,
    base: null,
    overlay: null,
    test_form: false,
    ...more,
  }) as PortalMaterialItem
const NO_ATTEMPTS = { presentation: null, last: null, best: null }
const task = (id: string, task_type: string, test_form = false) =>
  material(id, 'text', { kind: 'task', task_type, test_form, overlay: NO_ATTEMPTS })

const DOCUMENTS = [
  material('youtube', 'video'),
  material('shorts', 'video'),
  material('video', 'video'),
  material('slides', 'presentation', { purpose: 'slides' }),
  material('notes', 'text'),
  material('pdf', 'text'),
  material('txt', 'text'),
  material('html', 'text'),
  material('audio', 'audio'),
  material('code', 'code'),
  material('web', 'web'),
  material('docx', 'text'),
  material('pending', 'presentation'),
  task('test', 'test', true),
  task('homework', 'task'),
  task('project', 'project'),
]
const TREE: PortalMaterialTreeNode = {
  id: 'r',
  title: 'Python Starter',
  order: 0,
  default_language: null,
  documents: [],
  children: [
    {
      id: 'n1',
      title: 'Заняття 1. Вступ',
      order: 0,
      default_language: null,
      documents: DOCUMENTS,
      children: [],
    },
  ],
}
const file = (name: string): PortalMediaResponse => ({
  kind: 'file',
  url: `https://files.example/${name}?signed=1`,
  slide_urls: null,
})
const SLIDES = ['1', '2', '3'].map((n) => `https://files.example/${n}.webp`)
const MEDIA: Record<string, PortalMediaResponse> = {
  youtube: { kind: 'external', url: 'https://youtu.be/dQw4w9WgXcQ', slide_urls: null },
  shorts: { kind: 'external', url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ', slide_urls: null },
  video: file('lecture.mp4'),
  slides: { kind: 'slides', url: null, slide_urls: SLIDES },
  notes: file('notes.md'),
  pdf: file('book.pdf'),
  txt: file('readme.txt'),
  html: file('page.html'),
  audio: file('talk.mp3'),
  code: file('main.py'),
  web: { kind: 'external', url: 'https://example.com', slide_urls: null },
  docx: file('plan.docx'),
  pending: { kind: 'slides', url: null, slide_urls: [] },
  homework: file('task.md'),
  project: file('task.md'),
}

const scrollTo = vi.fn()
const scrollBy = vi.fn()
const root = document.documentElement

function load() {
  nameEntry()
  return render(
    <BrowserRouter>
      <PortalApp />
    </BrowserRouter>,
  )
}
/** The address typed, after another page of the same tab. */
async function open(step: string) {
  window.history.pushState(null, '', `/${T}/courses/r`)
  window.history.pushState(null, '', `${LESSON}/${step}`)
  load()
  await screen.findByRole('heading', { level: 2, name: `Крок ${step}` })
}
/** The document is gone as it was, and what React would have undone with it. */
function reload() {
  window.dispatchEvent(new Event('pagehide'))
  const kept = { ...sessionStorage }
  cleanup()
  sessionStorage.clear()
  Object.entries(kept).forEach(([key, value]) => sessionStorage.setItem(key, value))
  load()
}
const back = () =>
  act(async () => {
    const arrived = new Promise((done) => window.addEventListener('popstate', done, { once: true }))
    window.history.back()
    await arrived
  })

const opener = () => screen.queryByRole('button', { name: 'На весь екран' })
const findOpener = () => screen.findByRole('button', { name: 'На весь екран' })
const wide = () => screen.queryByRole('dialog', { name: /^Заняття 1\. Вступ/ })
const closer = () => screen.getByRole('button', { name: 'Згорнути' })
const widen = async () => {
  fireEvent.click(await findOpener())
  return screen.findByRole('dialog', { name: /^Заняття 1\. Вступ/ })
}
const closed = () => waitFor(() => expect(wide()).toBeNull())
/** Nothing of it is left on the page: it scrolls, and all of it is within reach. */
const expectPageBack = () => {
  expect(root.style.overflow).toBe('')
  expect(document.querySelector('[inert]')).toBeNull()
}

/** The browser's own full screen; what it is asked for comes true when the test says. */
function giveFullScreen() {
  let current: Element | null = null
  const become = (el: Element | null) =>
    act(async () => {
      current = el
      document.dispatchEvent(new Event('fullscreenchange'))
    })
  const request = vi.fn(() => Promise.resolve())
  const exit = vi.fn(async () => {
    await become(null)
  })
  Object.defineProperty(document, 'fullscreenElement', { get: () => current, configurable: true })
  Element.prototype.requestFullscreen = request
  document.exitFullscreen = exit
  return { request, exit, become }
}

/** Long enough for jsdom to go over an entry of the history, and for Node to tell of a promise nobody caught. */
const aMoment = () => act(() => new Promise<void>((done) => setTimeout(done, 50)))
interface Listened {
  on: (event: string, heard: (reason: unknown) => void) => void
  off: Listened['on']
}
async function unhandledDuring(what: () => unknown): Promise<unknown[]> {
  const { process } = globalThis as unknown as { process: Listened }
  const unhandled: unknown[] = []
  const heard = (reason: unknown) => void unhandled.push(reason)
  process.on('unhandledRejection', heard)
  await what()
  await aMoment()
  process.off('unhandledRejection', heard)
  return unhandled
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  for (const mock of [scrollTo, scrollBy, ...Object.values(api)]) mock.mockReset()
  window.scrollTo = scrollTo as typeof window.scrollTo
  window.scrollBy = scrollBy as typeof window.scrollBy
  HTMLDialogElement.prototype.showModal ??= function () {
    this.open = true
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response('# Рядки\n\nТекст у лапках.\n\nКінець.'))),
  )
  api.me.mockResolvedValue({ interface_language: null })
  api.courseMaterials.mockResolvedValue(TREE)
  api.material.mockImplementation((id: string) => Promise.resolve(MEDIA[id]))
  api.submissions.mockResolvedValue([])
  api.languages.mockResolvedValue({ items: [], total: 0 })
  api.estimateTask.mockResolvedValue({
    price_units: 0,
    available_units: 0,
    enough: true,
    missing_units: 0,
    charging_enabled: false,
    basis: 'typical',
    paid_by: 'self',
  })
  api.submissionPolicy.mockResolvedValue({ policies: {} })
  api.testStructure.mockResolvedValue({ version: 'v1', accepting_answers: true, questions: [] })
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
  Reflect.deleteProperty(document, 'fullscreenElement')
  Reflect.deleteProperty(document, 'exitFullscreen')
  Reflect.deleteProperty(Element.prototype, 'requestFullscreen')
  for (const own of ['orientation', 'width', 'height']) Reflect.deleteProperty(window.screen, own)
  for (const own of ['naturalWidth', 'naturalHeight']) {
    Reflect.deleteProperty(HTMLImageElement.prototype, own)
  }
  for (const own of ['videoWidth', 'videoHeight']) {
    Reflect.deleteProperty(HTMLVideoElement.prototype, own)
  }
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.style.pointerEvents = ''
})

describe('the button', () => {
  it.each(['youtube', 'video', 'slides', 'notes', 'pdf', 'txt', 'html'])(
    'is by the name of what the portal shows itself: %s',
    async (step) => {
      await open(step)
      expect(await findOpener()).toBeInTheDocument()
    },
  )

  it.each(['audio', 'code', 'web', 'docx', 'pending'])(
    'is not where there is nothing to open wide: %s',
    async (step) => {
      await open(step)
      await waitFor(() => expect(screen.queryByText('Завантаження…')).toBeNull())
      expect(opener()).toBeNull()
    },
  )

  it.each(['test', 'homework', 'project'])('is not on a task: %s', async (step) => {
    await open(step)
    if (step !== 'test') await screen.findAllByText('Текст у лапках.')
    await act(async () => undefined)
    expect(opener()).toBeNull()
  })

  it('is not there when the text could not be read', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('network'))))
    await open('notes')
    await screen.findByText('Не вдалося завантажити конспект.')
    expect(opener()).toBeNull()
  })
})

describe('a material opened wide', () => {
  it('says the lesson and what the step is for, and holds the focus', async () => {
    await open('slides')
    const frame = await widen()
    expect(frame).toHaveAccessibleName('Заняття 1. Вступ Презентація')
    expect(frame).toContainElement(document.activeElement as HTMLElement)
    expect(root.style.overflow).toBe('hidden')
    // Everything around is out of reach, the button that opened it among it.
    expect(opener()!.closest('[inert]')).not.toBeNull()
    expect(screen.getByRole('link', { name: 'Назад' }).closest('[inert]')).not.toBeNull()
    expect(frame.closest('[inert]')).toBeNull()
  })

  it.each(['youtube', 'video', 'slides', 'notes', 'pdf', 'txt'])(
    'is the same element all along, neither moved nor made anew: %s',
    async (step) => {
      await open(step)
      await findOpener()
      if (step === 'youtube') {
        fireEvent.click(screen.getByRole('button', { name: /^Відтворити відео/ }))
      }
      const shown = () =>
        document.querySelector('main :is(iframe, video, img)') ?? screen.getByText('Текст у лапках.')
      const before = shown()
      const src = before.getAttribute('src')
      const removed = vi.fn()
      const watch = new MutationObserver((records) =>
        records.forEach((record) =>
          record.removedNodes.forEach((node) => node.contains(before) && removed()),
        ),
      )
      watch.observe(document.body, { childList: true, subtree: true })
      expect(await widen()).toContainElement(before as HTMLElement)
      fireEvent.click(closer())
      await closed()
      expect(shown()).toBe(before)
      expect(before.getAttribute('src')).toBe(src)
      watch.takeRecords()
      expect(removed).not.toHaveBeenCalled()
      watch.disconnect()
    },
  )

  const CLOSINGS: [string, () => unknown][] = [
    ['the button', () => fireEvent.click(closer())],
    ['Esc', () => fireEvent.keyDown(document.activeElement!, { key: 'Escape' })],
    ['the browser’s own "back" and the phone’s gesture', back],
  ]
  it.each(CLOSINGS)('%s closes it: the same step, the focus on the button', async (_, close) => {
    await open('slides')
    await widen()
    await act(async () => void (await close()))
    await closed()
    expect(window.location.pathname).toBe(`${LESSON}/slides`)
    expect(opener()).toHaveFocus()
    expectPageBack()
    // Nothing of it is left in the history: the next "back" leaves the step.
    await back()
    expect(window.location.pathname).toBe(`/${T}/courses/r`)
  })

  it('pressed twice, open and closed again: one entry of the history each time', async () => {
    await open('slides')
    const button = await findOpener()
    act(() => {
      button.click()
      button.click()
    })
    await waitFor(() => expect(wide()).not.toBeNull())
    const cross = closer()
    act(() => {
      cross.click()
      cross.click()
    })
    await closed()
    await act(async () => undefined)
    expect(window.location.pathname).toBe(`${LESSON}/slides`)
    await widen()
    fireEvent.click(closer())
    await closed()
    await back()
    expect(window.location.pathname).toBe(`/${T}/courses/r`)
  })

  it('the second press of two does not fall on what has come under it', async () => {
    await open('slides')
    const frame = await widen()
    expect(frame.style.pointerEvents).toBe('none')
    await waitFor(() => expect(frame.style.pointerEvents).toBe(''))
    fireEvent.click(closer())
    await closed()
    expect(document.body.style.pointerEvents).toBe('none')
    await waitFor(() => expect(document.body.style.pointerEvents).toBe(''))
  })

  it('"forward" opens it again, and it closes as before', async () => {
    await open('slides')
    await widen()
    fireEvent.click(closer())
    await closed()
    act(() => window.history.forward())
    await waitFor(() => expect(wide()).not.toBeNull())
    fireEvent.keyDown(window, { key: 'Escape' })
    await closed()
    expectPageBack()
  })

  it('a reload finds it open, and the page behind it whole once it is closed', async () => {
    await open('slides')
    await widen()
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    await screen.findByText('2 / 3')
    reload()
    await waitFor(() => expect(wide()).not.toBeNull())
    expect(screen.getByText('2 / 3')).toBeInTheDocument()
    expect(root.style.overflow).toBe('hidden')
    fireEvent.click(closer())
    await closed()
    expect(opener()).toHaveFocus()
    expect(screen.getByText('2 / 3')).toBeInTheDocument()
    expectPageBack()
  })

  it('a reload that cannot show the material leaves a page that scrolls', async () => {
    await open('slides')
    await widen()
    api.material.mockRejectedValue(new Error('network'))
    reload()
    await screen.findByText('Не вдалося завантажити матеріал.')
    expect(wide()).toBeNull()
    expectPageBack()
  })

  it('the session over: the page of the sign-in scrolls', async () => {
    await open('slides')
    await widen()
    await act(async () => usePortalSession.getState().clear())
    await waitFor(() => expect(window.location.pathname).toBe(`/${T}/login`))
    expect(wide()).toBeNull()
    expectPageBack()
  })

  it('another step opened meanwhile: its page scrolls', async () => {
    await open('slides')
    await widen()
    await act(async () => {
      window.history.pushState({ key: 'other' }, '', `${LESSON}/web`)
      window.dispatchEvent(new PopStateEvent('popstate', { state: { key: 'other' } }))
    })
    await screen.findByRole('heading', { level: 2, name: 'Крок web' })
    expect(wide()).toBeNull()
    expectPageBack()
  })
})

describe('the browser’s own full screen', () => {
  it('is asked for by the press itself, for the frame', async () => {
    const { request } = giveFullScreen()
    await open('slides')
    fireEvent.click(await findOpener())
    expect(request).toHaveBeenCalledOnce()
    await waitFor(() => expect(wide()).not.toBeNull())
    expect(request.mock.contexts).toEqual([wide()])
  })

  it('refused: the window is all of it, and nothing is said', async () => {
    giveFullScreen()
    // Not a mock: one of those looks at its own promise, which then counts as caught.
    Element.prototype.requestFullscreen = () =>
      Promise.reject(new TypeError('Permissions check failed'))
    await open('slides')
    let frame: HTMLElement | null = null
    const unhandled = await unhandledDuring(async () => (frame = await widen()))
    expect(unhandled).toEqual([])
    expect(wide()).toBe(frame)
    expect(window.history.state).toMatchObject({ usr: { full: true } })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  /** As in a browser: what is outside of its full screen takes no focus. */
  const guardFocus = () => {
    const focus = HTMLElement.prototype.focus
    vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (this: HTMLElement, how) {
      if (document.fullscreenElement?.contains(this) !== false) focus.call(this, how)
    })
  }

  it('"back" out of it: the focus is on the button that opened it', async () => {
    const { become } = giveFullScreen()
    guardFocus()
    await open('slides')
    await become(await widen())
    await back()
    await closed()
    await waitFor(() => expect(opener()).toHaveFocus())
    expect(document.fullscreenElement).toBeNull()
  })

  it('"back" out of it, and the student is elsewhere before it is left: they stay there', async () => {
    const { become, exit } = giveFullScreen()
    guardFocus()
    let leave!: () => void
    exit.mockReturnValue(new Promise<void>((done) => (leave = done)))
    await open('slides')
    await become(await widen())
    await back()
    await closed()
    await become(null)
    const link = screen.getAllByRole('link')[0]!
    link.focus()
    await act(async () => leave())
    expect(link).toHaveFocus()
  })

  it('left by the browser (Esc, a gesture): the material closes', async () => {
    const { become } = giveFullScreen()
    await open('slides')
    await become(await widen())
    await become(null)
    await closed()
    expect(opener()).toHaveFocus()
    expectPageBack()
    await back()
    expect(window.location.pathname).toBe(`/${T}/courses/r`)
  })

  it.each([
    ['the button', () => fireEvent.click(closer())],
    ['"back"', back],
  ])('%s leaves it too', async (_, close) => {
    const { become, exit } = giveFullScreen()
    await open('slides')
    await become(await widen())
    await act(async () => void (await close()))
    await closed()
    expect(exit).toHaveBeenCalledOnce()
    expect(document.fullscreenElement).toBeNull()
    expect(window.location.pathname).toBe(`${LESSON}/slides`)
  })

  it('granted only after the student had closed it: it is left at once', async () => {
    const { become, exit } = giveFullScreen()
    await open('slides')
    const frame = await widen()
    fireEvent.click(closer())
    await closed()
    await become(frame)
    expect(exit).toHaveBeenCalledOnce()
    await act(async () => undefined)
    expect(window.location.pathname).toBe(`${LESSON}/slides`)
  })

  it('granted at once, before the page shows it open: it stays', async () => {
    const { request, exit, become } = giveFullScreen()
    await open('slides')
    const button = await findOpener()
    // Safari answers in some 14 ms.
    request.mockImplementation(function (this: Element) {
      void become(this)
      return Promise.resolve()
    })
    fireEvent.click(button)
    await waitFor(() => expect(wide()).not.toBeNull())
    await act(async () => undefined)
    expect(exit).not.toHaveBeenCalled()
    expect(document.fullscreenElement).toBe(wide())
  })

  it('that of the player in it, opened and left, closes nothing', async () => {
    const { become } = giveFullScreen()
    await open('youtube')
    fireEvent.click(await screen.findByRole('button', { name: /^Відтворити відео/ }))
    const frame = await widen()
    await become(frame)
    await become(document.querySelector('iframe'))
    await become(frame)
    expect(wide()).toBe(frame)
  })
})

// Android's own browser; on an iPhone there is no such thing. A phone that really
// turns is not to be had here nor in an emulator.
describe('a phone turns on its side by itself', () => {
  const hold = (what: object, sizes: Record<string, unknown>) =>
    Object.entries(sizes).forEach(([name, value]) =>
      Object.defineProperty(what, name, { value, configurable: true }),
    )
  const PHONE = { width: 412, height: 915 }
  const sized = (width: number, height: number) => {
    hold(HTMLImageElement.prototype, { naturalWidth: width, naturalHeight: height })
    hold(HTMLVideoElement.prototype, { videoWidth: width, videoHeight: height })
  }
  function giveOrientation(device = PHONE) {
    const lock = vi.fn((_: string) => Promise.resolve())
    const unlock = vi.fn()
    hold(window.screen, { ...device, orientation: { lock, unlock } })
    return { lock, unlock }
  }

  // The browser leaves its full screen within the press.
  const close = () => act(async () => void fireEvent.click(closer()))

  beforeEach(() => sized(1600, 900))

  it.each(['slides', 'video', 'youtube'])(
    'in the browser’s full screen, not before it: %s; closed, it turns freely',
    async (step) => {
      const { become } = giveFullScreen()
      const { lock, unlock } = giveOrientation()
      await open(step)
      const frame = await widen()
      expect(lock).not.toHaveBeenCalled()
      await become(frame)
      expect(lock.mock.calls).toEqual([['landscape']])
      expect(unlock).not.toHaveBeenCalled()
      await close()
      await closed()
      expect(unlock).toHaveBeenCalledOnce()
    },
  )

  it.each<[string, (become: (el: Element | null) => unknown) => unknown]>([
    ['"back"', back],
    ['the browser itself', (become) => become(null)],
  ])('closed by %s, it turns freely too', async (_, leave) => {
    const { become } = giveFullScreen()
    const { unlock } = giveOrientation()
    await open('slides')
    await become(await widen())
    await leave(become)
    await closed()
    expect(unlock).toHaveBeenCalledOnce()
  })

  it.each(['notes', 'pdf', 'txt'])('not for what is read: %s', async (step) => {
    const { become } = giveFullScreen()
    const { lock } = giveOrientation()
    await open(step)
    await become(await widen())
    expect(lock).not.toHaveBeenCalled()
  })

  it.each(['slides', 'video'])('not for what is taller than wide: %s', async (step) => {
    sized(900, 1600)
    const { become } = giveFullScreen()
    const { lock, unlock } = giveOrientation()
    await open(step)
    await become(await widen())
    expect(lock).not.toHaveBeenCalled()
    await close()
    await closed()
    expect(unlock).not.toHaveBeenCalled()
  })

  it('not for a YouTube short, which is tall', async () => {
    const { become } = giveFullScreen()
    const { lock } = giveOrientation()
    await open('shorts')
    await become(await widen())
    expect(lock).not.toHaveBeenCalled()
  })

  it('opened before its size is known: as soon as it is', async () => {
    sized(0, 0)
    const { become } = giveFullScreen()
    const { lock } = giveOrientation()
    await open('video')
    await become(await widen())
    expect(lock).not.toHaveBeenCalled()
    sized(1600, 900)
    fireEvent.loadedMetadata(document.querySelector('video')!)
    expect(lock).toHaveBeenCalledOnce()
  })

  it('not a tablet or a computer', async () => {
    const { become } = giveFullScreen()
    const { lock } = giveOrientation({ width: 800, height: 1280 })
    await open('slides')
    await become(await widen())
    expect(lock).not.toHaveBeenCalled()
  })

  it('not in a window without the browser’s full screen, as on an iPhone', async () => {
    const { lock } = giveOrientation()
    await open('slides')
    await widen()
    fireEvent.load(screen.getByRole('img'))
    expect(lock).not.toHaveBeenCalled()
  })

  it('not when the full screen was granted only after the student had closed it', async () => {
    const { become } = giveFullScreen()
    const { lock } = giveOrientation()
    await open('slides')
    const frame = await widen()
    await close()
    await closed()
    await become(frame)
    expect(lock).not.toHaveBeenCalled()
  })

  it.each<[string, unknown]>([
    ['refuses', { lock: () => Promise.reject(new DOMException('no', 'NotSupportedError')), unlock: () => undefined }],
    ['knows no such thing', { type: 'portrait-primary' }],
    ['does not speak of turning at all', undefined],
  ])('a browser that %s: it stays as it is, without a word', async (_, orientation) => {
    const { become } = giveFullScreen()
    hold(window.screen, { ...PHONE, orientation })
    await open('slides')
    const frame = await widen()
    const unhandled = await unhandledDuring(() => become(frame))
    expect(unhandled).toEqual([])
    expect(wide()).toBe(frame)
    await close()
    await closed()
    expect(opener()).toHaveFocus()
  })
})

// jsdom has no layout: that the place holds was seen in Chromium and WebKit.
describe('the place on the page behind what does not scroll', () => {
  const standAt = (y: number) => vi.spyOn(window, 'scrollY', 'get').mockReturnValue(y)

  it.each(['slides', 'video', 'pdf'])('%s: a taller window cannot scroll the page away', async (step) => {
    await open(step)
    const dialog = await widen()
    const place = dialog.parentElement!
    expect(place.style.height).toMatch(/^calc\(\d+px \+ 100vh\)$/)
    reload()
    await waitFor(() => expect(wide()).not.toBeNull())
    expect(wide()!.parentElement!.style.height).toBe('calc(0px + 100vh)')
    fireEvent.click(closer())
    await closed()
    expect(document.querySelector<HTMLElement>('main [style*=height]:not([style*=width])')).toBeNull()
  })

  it('closed by "back" in the browser’s full screen: put back once the window has its size', async () => {
    const { exit, become } = giveFullScreen()
    let left!: () => void
    exit.mockImplementation(() => new Promise<void>((resolve) => (left = resolve)))
    await open('slides')
    const dialog = await widen()
    await become(dialog)
    const y = standAt(110)
    await back()
    expect(wide()).toBeNull()
    y.mockReturnValue(0)
    scrollTo.mockClear()
    await act(async () => left())
    expect(scrollTo).toHaveBeenCalledWith({ top: 110, behavior: 'instant' })
  })

  it('and not another page, opened in the meantime', async () => {
    const { exit, become } = giveFullScreen()
    let left!: () => void
    exit.mockImplementation(() => new Promise<void>((resolve) => (left = resolve)))
    await open('slides')
    await become(await widen())
    const y = standAt(110)
    await back()
    y.mockReturnValue(0)
    fireEvent.click(screen.getByRole('link', { name: /^Далі/ }))
    await screen.findByRole('heading', { level: 2, name: 'Крок notes' })
    scrollTo.mockClear()
    await act(async () => left())
    expect(scrollTo).not.toHaveBeenCalled()
  })
})

describe('the slides and the keyboard', () => {
  const key = (name: string, more = {}) => fireEvent.keyDown(document.body, { key: name, ...more })

  it('← and → turn them, not past the ends; the slide stays after closing', async () => {
    await open('slides')
    const frame = within(await widen())
    key('ArrowLeft')
    expect(frame.getByText('1 / 3')).toBeInTheDocument()
    key('ArrowRight')
    key('ArrowRight')
    key('ArrowRight')
    expect(frame.getByText('3 / 3')).toBeInTheDocument()
    key('ArrowLeft')
    expect(frame.getByText('2 / 3')).toBeInTheDocument()
    fireEvent.click(closer())
    await closed()
    expect(screen.getByText('2 / 3')).toBeInTheDocument()
  })

  it('Alt+← is the browser’s, and on the page the arrows are nobody’s', async () => {
    await open('slides')
    await findOpener()
    key('ArrowRight')
    expect(screen.getByText('1 / 3')).toBeInTheDocument()
    await widen()
    key('ArrowRight')
    key('ArrowLeft', { altKey: true })
    expect(screen.getByText('2 / 3')).toBeInTheDocument()
  })
})

describe('the place in a text', () => {
  // A page as the browser would lay it out: the text begins 500 px down it, and in
  // the wide frame 24 px under a bar of 60.
  let y = 0
  let inner = 0
  const pane = () => document.querySelector<HTMLElement>('[role=dialog] [tabindex]')
  const paragraph = () => screen.getByText('Текст у лапках.')

  beforeEach(() => {
    y = 0
    inner = 0
    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => y)
    scrollBy.mockImplementation(({ top }: { top: number }) => {
      y = Math.max(0, y + top)
    })
    vi.spyOn(Element.prototype, 'scrollTop', 'get').mockImplementation(() => inner)
    vi.spyOn(Element.prototype, 'scrollTop', 'set').mockImplementation((to) => {
      inner = Math.max(0, to)
    })
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const text = pane() ? 60 + 24 - inner : 500 - y
      const own = this === pane() ? 60 : this === paragraph() ? text + 1000 : text
      const top = pane() && !pane()!.contains(this) ? 500 - y : own
      return { top, bottom: top + 400 } as DOMRect
    })
  })
  const read = async (to: number) => {
    inner = to
    await act(async () => void pane()!.dispatchEvent(new Event('scroll')))
  }

  it('opened from the middle, it goes on from there', async () => {
    await open('notes')
    await findOpener()
    y = 1700
    await widen()
    expect(60 + 24 - inner - 60).toBe(500 - 1700)
  })

  it('read further in the wide frame: the page is at the same line after it', async () => {
    await open('notes')
    await widen()
    expect(inner).toBe(0)
    await read(1100)
    const line = paragraph().getBoundingClientRect().top - 60
    fireEvent.click(closer())
    await closed()
    expect(paragraph().getBoundingClientRect().top).toBe(line)
  })

  it('opened and closed, nothing read: the page has not moved', async () => {
    await open('notes')
    await findOpener()
    y = 200
    await widen()
    fireEvent.click(closer())
    await closed()
    expect(y).toBe(200)
  })
})
