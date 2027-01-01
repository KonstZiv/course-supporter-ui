import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { SlidesCarousel } from './SlidesCarousel'

// Slides turned by a finger, and the next one loaded ahead. A finger is played by
// the pointer events a browser sends; which of its moves the browser keeps for
// itself (scrolling, zooming) and how it looks is checked in a browser.

const SLIDES = ['1', '2', '3', '4'].map((n) => `https://files.example/${n}.webp`)
const onSlide = vi.fn()

const show = (first = 0, full = false) =>
  render(<SlidesCarousel slides={SLIDES} first={first} onSlide={onSlide} full={full} />)
const slide = () => screen.getByRole('img')
const at = () => Number(screen.getByText(/^\d \/ 4$/).textContent!.split(' ')[0])

type Point = [x: number, y: number]
const touch = { pointerType: 'touch', isPrimary: true, pointerId: 1 }
const down = ([clientX, clientY]: Point, more = {}) =>
  fireEvent.pointerDown(slide(), { ...touch, clientX, clientY, ...more })
const up = ([clientX, clientY]: Point, more = {}) =>
  fireEvent.pointerUp(slide(), { ...touch, clientX, clientY, ...more })
function swipe(from: Point, to: Point, more = {}) {
  down(from, more)
  fireEvent.pointerMove(slide(), { ...touch, clientX: to[0], clientY: to[1], ...more })
  up(to, more)
}
const LEFT: [Point, Point] = [[300, 200], [180, 205]]
const RIGHT: [Point, Point] = [[120, 200], [240, 195]]
const second = { isPrimary: false, pointerId: 2 }

/** The page made larger with two fingers, or brought back. */
let scale = 1
const zoom = (to: number) =>
  act(() => {
    scale = to
    window.visualViewport!.dispatchEvent(new Event('resize'))
  })

const widthBefore = window.innerWidth
beforeEach(() => {
  onSlide.mockReset()
  window.innerWidth = 390
  scale = 1
  const view = new EventTarget()
  Object.defineProperty(view, 'scale', { get: () => scale })
  vi.stubGlobal('visualViewport', view)
})
afterEach(() => {
  window.innerWidth = widthBefore
  vi.unstubAllGlobals()
})

describe.each([
  ['on the page', false],
  ['over the whole screen', true],
])('a finger, %s', (_, full) => {
  it('to the left — the next slide, to the right — the one before', () => {
    show(1, full)
    swipe(...LEFT)
    expect(at()).toBe(3)
    expect(slide()).toHaveAttribute('src', SLIDES[2])
    expect(onSlide).toHaveBeenLastCalledWith(2)
    swipe(...RIGHT)
    expect(at()).toBe(2)
    expect(onSlide).toHaveBeenLastCalledWith(1)
  })

  it('several moves one after another: a slide for each', () => {
    show(0, full)
    swipe(...LEFT)
    swipe(...LEFT)
    swipe(...LEFT)
    expect(at()).toBe(4)
    expect(onSlide.mock.calls).toEqual([[1], [2], [3]])
  })

  it('does not go round: past the first and the last there is nothing', () => {
    show(0, full)
    swipe(...RIGHT)
    expect(at()).toBe(1)
    for (let i = 0; i < 5; i++) swipe(...LEFT)
    expect(at()).toBe(4)
    expect(onSlide).toHaveBeenCalledTimes(3)
  })
})

describe('what is not a turn', () => {
  it.each<[string, Point, Point, number]>([
    ['39 px', [300, 200], [261, 200], 2],
    ['40 px', [300, 200], [260, 200], 3],
    ['aslant, more down than aside', [300, 200], [240, 265], 2],
    ['aslant, more aside than down', [300, 200], [235, 260], 3],
    ['down the page', [300, 200], [300, 500], 2],
    ['a tap', [300, 200], [300, 200], 2],
    ['from the left edge of the screen: the browser’s "back"', [8, 200], [200, 200], 2],
    ['from the right edge', [385, 200], [200, 200], 2],
  ])('%s', (_, from, to, slideNow) => {
    show(1)
    swipe(from, to)
    expect(at()).toBe(slideNow)
  })

  it('a move the browser took for scrolling', () => {
    show(1)
    down([300, 200])
    fireEvent.pointerCancel(slide(), touch)
    up([180, 200])
    expect(at()).toBe(2)
  })

  it('a mouse that drags', () => {
    show(1)
    swipe(...LEFT, { pointerType: 'mouse' })
    expect(at()).toBe(2)
  })

  it('two fingers, whichever is lifted first; one finger after them turns again', () => {
    show(1)
    down([300, 200])
    down([200, 200], second)
    up([100, 200])
    up([60, 200], second)
    expect(at()).toBe(2)
    down([300, 200])
    down([200, 200], second)
    up([60, 200], second)
    up([100, 200])
    expect(at()).toBe(2)
    swipe(...LEFT)
    expect(at()).toBe(3)
  })

  it('while the page is enlarged a finger moves it, and the browser is free to', () => {
    show(1)
    const ground = slide().closest('[class*=touch-]')!
    expect(ground).toHaveClass('touch-pan-y', 'touch-pinch-zoom')
    zoom(2)
    expect(ground).not.toHaveClass('touch-pan-y')
    swipe(...LEFT)
    expect(at()).toBe(2)
    zoom(1)
    expect(ground).toHaveClass('touch-pan-y', 'touch-pinch-zoom')
    swipe(...LEFT)
    expect(at()).toBe(3)
  })

  it('a browser that does not say how large the page is: a finger turns', () => {
    vi.stubGlobal('visualViewport', undefined)
    show(1)
    swipe(...LEFT)
    expect(at()).toBe(3)
  })
})

describe('the next slide is loaded ahead', () => {
  const asked: string[] = []
  beforeEach(() => {
    asked.length = 0
    vi.stubGlobal(
      'Image',
      class {
        set src(url: string) {
          asked.push(url)
        }
      },
    )
  })

  it('once the one on screen is there, and not before', () => {
    show()
    expect(asked).toEqual([])
    fireEvent.load(slide())
    expect(asked).toEqual([SLIDES[1]])
    swipe(...LEFT)
    expect(asked).toEqual([SLIDES[1]])
    fireEvent.load(slide())
    expect(asked).toEqual([SLIDES[1], SLIDES[2]])
  })

  it('after the last there is nothing to load', () => {
    show(3)
    fireEvent.load(slide())
    expect(asked).toEqual([])
  })
})
