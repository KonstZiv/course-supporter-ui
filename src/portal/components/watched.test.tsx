import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { PortalMaterialView } from './PortalMaterialView'
import { usePortalSession } from '../stores/session'
import type { PortalMaterialItem, PortalMediaResponse, PortalSourceType } from '../types'

// Where the student stopped in a video or a recording, while the tab is open. The
// player of YouTube is played here by the messages it sends to the page; that the
// real one sends them is checked in a browser.

const PLAYER = 'https://www.youtube-nocookie.com'
const KEY = 'cs_portal_places'

const item = (id: string, source_type: PortalSourceType) =>
  ({ id, kind: 'material', label: 'Лекція', source_type, order: 0 }) as PortalMaterialItem
const youtube = (url = 'https://youtu.be/dQw4w9WgXcQ'): PortalMediaResponse => ({
  kind: 'external',
  url,
  slide_urls: null,
})
const file = (name: string): PortalMediaResponse => ({
  kind: 'file',
  url: `https://files.example/${name}`,
  slide_urls: null,
})

const show = (media: PortalMediaResponse, id = 'm1', source: PortalSourceType = 'video') =>
  render(<PortalMaterialView media={media} item={item(id, source)} />)

const signIn = (studentId = 's1') =>
  usePortalSession
    .getState()
    .setSession({ token: 'jwt', tenantId: 't', studentId, displayName: null })

const press = () => {
  fireEvent.click(screen.getByRole('button', { name: /^Відтворити відео/ }))
  return document.querySelector('iframe')!
}
const address = (frame: HTMLIFrameElement) => new URL(frame.src)
const startOf = (frame: HTMLIFrameElement) => address(frame).searchParams.get('start')

const say = (
  frame: HTMLIFrameElement,
  info: object | null,
  { origin = PLAYER, source = frame.contentWindow as MessageEventSource | null } = {},
) =>
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', {
        data: JSON.stringify({ event: 'infoDelivery', info, id: 1, channel: 'widget' }),
        origin,
        source,
      }),
    )
  })

const play = (player: HTMLMediaElement, seconds: number, length: number) => {
  Object.defineProperty(player, 'duration', { value: length, configurable: true })
  player.currentTime = seconds
  fireEvent.timeUpdate(player)
}
const loaded = (player: HTMLMediaElement, length: number) => {
  Object.defineProperty(player, 'duration', { value: length, configurable: true })
  fireEvent.loadedMetadata(player)
}
const kept = () => sessionStorage.getItem(KEY)

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  signIn()
})

describe('a video on YouTube', () => {
  it('loads nothing before the press; then speaks to this page and offers no other videos', () => {
    const { container } = show(youtube())
    expect(container.querySelector('iframe, script')).toBeNull()
    const url = address(press())
    expect(url.origin + url.pathname).toBe(`${PLAYER}/embed/dQw4w9WgXcQ`)
    expect(Object.fromEntries(url.searchParams)).toEqual({
      autoplay: '1',
      rel: '0',
      enablejsapi: '1',
      origin: window.location.origin,
    })
    expect(document.querySelector('script')).toBeNull()
  })

  it('goes on from where the student stopped when they come back to the step', () => {
    const { unmount } = show(youtube())
    say(press(), { currentTime: 312.7, duration: 780 })
    unmount()
    show(youtube())
    expect(startOf(press())).toBe('312')
  })

  const fromStart = () => screen.queryByRole('button', { name: 'Почати спочатку' })

  it.each([
    [7.9, '0:07'],
    [252.7, '4:12'],
    [3600, '1:00:00'],
    [3852, '1:04:12'],
  ])('says where it will go on from: %d s → %s', (seconds, time) => {
    const { unmount } = show(youtube())
    expect(screen.queryByText(/^Продовжиться/)).toBeNull()
    expect(fromStart()).toBeNull()
    say(press(), { currentTime: seconds, duration: 7200 })
    unmount()
    const { container } = show(youtube())
    expect(screen.getByText(`Продовжиться з ${time}.`)).toBeVisible()
    expect(container.querySelector('iframe')).toBeNull()
    press()
    expect(screen.queryByText(/^Продовжиться/)).toBeNull()
    expect(fromStart()).toBeNull()
  })

  it.each([
    ['from the very start', 'https://youtu.be/dQw4w9WgXcQ', null],
    ['from where the author’s link says', 'https://youtu.be/dQw4w9WgXcQ?t=90', '90'],
  ])('"from the beginning": plays at once, %s, and the place is forgotten', (_, url, start) => {
    const first = show(youtube(url))
    say(press(), { currentTime: 252, duration: 780 })
    first.unmount()
    const second = show(youtube(url))
    fireEvent.click(fromStart()!)
    const frame = document.querySelector('iframe')!
    expect(startOf(frame)).toBe(start)
    expect(address(frame).searchParams.get('autoplay')).toBe('1')
    second.unmount()
    show(youtube(url))
    expect(fromStart()).toBeNull()
    expect(startOf(press())).toBe(start)
  })

  it('"from the beginning", then watched on: the new place is kept', () => {
    const first = show(youtube())
    say(press(), { currentTime: 252, duration: 780 })
    first.unmount()
    const second = show(youtube())
    fireEvent.click(fromStart()!)
    say(document.querySelector('iframe')!, { currentTime: 30, duration: 780 })
    second.unmount()
    show(youtube())
    expect(screen.getByText('Продовжиться з 0:30.')).toBeVisible()
  })

  it('"from the beginning" of one video leaves the place in another', () => {
    for (const id of ['m1', 'm2']) {
      const { unmount } = show(youtube(), id)
      say(press(), { currentTime: 252, duration: 780 })
      unmount()
    }
    const { unmount } = show(youtube(), 'm1')
    fireEvent.click(fromStart()!)
    unmount()
    show(youtube(), 'm2')
    expect(screen.getByText('Продовжиться з 4:12.')).toBeVisible()
  })

  it('each video has a place of its own', () => {
    const first = show(youtube())
    say(press(), { currentTime: 312, duration: 780 })
    first.unmount()
    const second = show(youtube(), 'm2')
    expect(startOf(press())).toBeNull()
    second.unmount()
    show(youtube())
    expect(startOf(press())).toBe('312')
  })

  it('the time in the author’s link counts until the student has a place of their own', () => {
    const link = youtube('https://youtu.be/dQw4w9WgXcQ?t=90')
    const { unmount } = show(link)
    const frame = press()
    expect(startOf(frame)).toBe('90')
    say(frame, { currentTime: 40, duration: 780 })
    unmount()
    show(link)
    expect(startOf(press())).toBe('40')
  })

  it.each([
    [771, null],
    [770, '770'],
  ])('left at %i of 780 s → start %s', (seconds, start) => {
    const { unmount } = show(youtube())
    const frame = press()
    say(frame, { currentTime: 500, duration: 780 })
    // The length is not said again every time.
    say(frame, { currentTime: seconds, playerState: 2 })
    unmount()
    show(youtube())
    expect(startOf(press())).toBe(start)
  })

  it('a player that is being loaded stands at 0: the place kept is not lost', () => {
    const first = show(youtube())
    say(press(), { currentTime: 312, duration: 780 })
    first.unmount()
    const second = show(youtube())
    say(press(), { currentTime: 0, duration: 780, playerState: -1 })
    second.unmount()
    show(youtube())
    expect(startOf(press())).toBe('312')
  })

  it.each([
    ['another site', { origin: 'https://evil.example' }],
    ['youtube.com', { origin: 'https://www.youtube.com' }],
    ['another window', { source: window as MessageEventSource }],
    ['no window', { source: null }],
  ])('a message from %s is not heard', (_, from) => {
    const { unmount } = show(youtube())
    say(press(), { currentTime: 312, duration: 780 }, from)
    unmount()
    show(youtube())
    expect(startOf(press())).toBeNull()
  })

  it.each([
    ['not JSON', '{x'],
    ['nothing', 'null'],
    ['a player ready', '{"event":"onReady"}'],
    ['no numbers', '{"info":{"currentTime":"312","duration":null}}'],
    ['an object', { info: { currentTime: 312 } }],
  ])('a message that is %s breaks nothing', (_, data) => {
    const { unmount } = show(youtube())
    const frame = press()
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', { data, origin: PLAYER, source: frame.contentWindow }),
      )
    })
    unmount()
    show(youtube())
    expect(startOf(press())).toBeNull()
  })

  it('is asked for its messages until it answers, and not for ever', () => {
    vi.useFakeTimers()
    show(youtube())
    const frame = press()
    const asked = vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => undefined)
    vi.advanceTimersByTime(3000)
    // Not loaded yet: there is no one to ask.
    expect(asked).not.toHaveBeenCalled()
    fireEvent.load(frame)
    vi.advanceTimersByTime(1000)
    expect(asked.mock.calls.length).toBeGreaterThan(0)
    expect(JSON.parse(asked.mock.calls[0]![0] as string)).toMatchObject({ event: 'listening' })
    expect(asked.mock.calls.every(([, to]) => (to as unknown) === PLAYER)).toBe(true)
    say(frame, { currentTime: 1 })
    asked.mockClear()
    vi.advanceTimersByTime(60_000)
    expect(asked).not.toHaveBeenCalled()
    // One that never answers.
    fireEvent.load(frame)
    vi.advanceTimersByTime(60_000)
    const times = asked.mock.calls.length
    vi.advanceTimersByTime(60_000)
    expect(asked).toHaveBeenCalledTimes(times)
    vi.useRealTimers()
  })
})

describe.each([
  ['video', 'lecture.mp4'],
  ['audio', 'talk.mp3'],
] as const)('a file: %s', (source, name) => {
  const player = () => document.querySelector<HTMLMediaElement>(source)!

  it('goes on from where the student stopped', () => {
    const { unmount } = show(file(name), 'm1', source)
    play(player(), 312.5, 780)
    unmount()
    show(file(name), 'm1', source)
    loaded(player(), 780)
    expect(player().currentTime).toBe(312.5)
  })

  it('watched to the end, it starts from the beginning', () => {
    const { unmount } = show(file(name), 'm1', source)
    play(player(), 312, 780)
    play(player(), 775, 780)
    unmount()
    show(file(name), 'm1', source)
    loaded(player(), 780)
    expect(player().currentTime).toBe(0)
  })

  it('a shorter one put in its place by the author starts from the beginning', () => {
    const { unmount } = show(file(name), 'm1', source)
    play(player(), 312, 780)
    unmount()
    show(file(name), 'm1', source)
    loaded(player(), 200)
    expect(player().currentTime).toBe(0)
  })
})

describe('the place in a video is written down', () => {
  const player = () => document.querySelector('video')!

  it('every few seconds and not oftener', () => {
    vi.useFakeTimers()
    show(file('lecture.mp4'))
    const write = vi.spyOn(Storage.prototype, 'setItem')
    // Four times a second for twenty seconds, as a browser says it.
    for (let i = 0; i < 80; i++) {
      vi.advanceTimersByTime(250)
      play(player(), 100 + i / 4, 780)
    }
    expect(write.mock.calls.length).toBeGreaterThanOrEqual(3)
    expect(write.mock.calls.length).toBeLessThanOrEqual(5)
    write.mockRestore()
    vi.useRealTimers()
  })

  it.each([
    ['at a pause', () => fireEvent.pause(player())],
    ['when the tab is closed', () => window.dispatchEvent(new Event('pagehide'))],
    ['when a phone hides it', () => document.dispatchEvent(new Event('visibilitychange'))],
  ])('%s, to the last second', (_, leave) => {
    show(file('lecture.mp4'))
    play(player(), 100, 780)
    play(player(), 103, 780)
    expect(kept()).not.toContain('103')
    leave()
    expect(kept()).toContain('103')
  })

  it('at a pause of the player of YouTube too', () => {
    show(youtube())
    const frame = press()
    say(frame, { currentTime: 100, duration: 780, playerState: 1 })
    say(frame, { currentTime: 103 })
    expect(kept()).not.toContain('103')
    say(frame, { playerState: 2 })
    expect(kept()).toContain('103')
  })

  it('in this tab alone, and is gone with the session', () => {
    const { unmount } = show(file('lecture.mp4'))
    play(player(), 100, 780)
    expect(kept()).toContain('100')
    expect(JSON.stringify({ ...localStorage })).not.toContain('100')
    act(() => usePortalSession.getState().clear())
    window.dispatchEvent(new Event('pagehide'))
    unmount()
    expect(sessionStorage).toHaveLength(0)
  })

  it('for this student: another one signed in from another tab starts from the beginning', () => {
    const { unmount } = show(youtube())
    say(press(), { currentTime: 312, duration: 780 })
    unmount()
    signIn('s2')
    const second = show(youtube())
    const frame = press()
    expect(startOf(frame)).toBeNull()
    say(frame, { currentTime: 50, duration: 780 })
    second.unmount()
    show(youtube())
    expect(startOf(press())).toBe('50')
  })

  it.each([
    ['another shape', '{"watched":3}'],
    ['no seconds', '{"watched":{"student":"s1"}}'],
    ['a second that is none', '{"watched":{"student":"s1","seconds":{"m1":"far"}}}'],
    ['one before the start', '{"watched":{"student":"s1","seconds":{"m1":-5}}}'],
  ])('a record that is %s: from the beginning', (_, record) => {
    sessionStorage.setItem(KEY, record)
    show(youtube())
    const frame = press()
    expect(startOf(frame)).toBeNull()
    say(frame, { currentTime: 50, duration: 780 })
    expect(kept()).toContain('50')
  })

  it('without a storage to keep it in the video plays as before', () => {
    const denied = vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })
    const { unmount } = show(youtube())
    say(press(), { currentTime: 312, duration: 780 })
    unmount()
    show(youtube())
    expect(startOf(press())).toBeNull()
    denied.mockRestore()
  })
})
