import { expect, it, vi } from 'vitest'
import { reveal } from './reveal'

it.each([
  ['above the screen', -10, 30, 1],
  ['under the bar at the foot of a phone', 744, 788, 1],
  ['below the screen', 900, 940, 1],
  ['in view: the page stays', 300, 340, 0],
])('%s', (_, top, bottom, times) => {
  window.innerHeight = 844
  const words = document.createElement('p')
  words.getBoundingClientRect = () => ({ top, bottom }) as DOMRect
  words.scrollIntoView = vi.fn()
  reveal(words)
  expect(words.scrollIntoView).toHaveBeenCalledTimes(times)
})
