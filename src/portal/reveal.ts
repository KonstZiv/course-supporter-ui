/** The bar with "back" and "next" at the foot of a phone, and a little over. */
const BAR = 96

/**
 * A ref for words that answer a press: on a phone they may come up past the edge
 * of the screen or under the bar at its foot. Once, when they appear; at once,
 * for a smooth scroll is dropped when the page is drawn anew in the middle of it.
 */
export function reveal(words: HTMLElement | null): void {
  if (words === null) return
  const { top, bottom } = words.getBoundingClientRect()
  if (top < 0 || bottom > window.innerHeight - BAR) {
    words.scrollIntoView({ block: 'center', behavior: 'instant' })
  }
}
