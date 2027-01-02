import { useEffect, type RefObject } from 'react'

/**
 * While ``on``: what comes into ``box`` by itself does not move the page under a
 * student who is below it, their focus there and on the screen, or the box out of
 * sight above: the page goes on by as much as the box has grown. Browsers do this
 * themselves, but lose the place when what they held on to is replaced; so that the
 * two do not add up, they are told not to.
 */
export function useStill(box: RefObject<HTMLElement | null>, on: boolean) {
  useEffect(() => {
    const el = box.current
    if (!el || !on) return
    let width = el.offsetWidth
    let height = el.offsetHeight
    const sizes = new ResizeObserver(() => {
      const turned = el.offsetWidth !== width
      const grown = el.offsetHeight - height
      width = el.offsetWidth
      height = el.offsetHeight
      if (turned || grown === 0) return
      const { bottom, right } = el.getBoundingClientRect()
      const at = document.activeElement?.getBoundingClientRect()
      // On a wide screen the form stands beside the box, and does not move with it.
      const below = at !== undefined && at.top >= bottom && at.left < right
      const seen = below && at.top - grown < window.innerHeight
      if (seen || bottom < grown) window.scrollBy({ top: grown, behavior: 'instant' })
    })
    sizes.observe(el)
    document.documentElement.style.overflowAnchor = 'none'
    return () => {
      sizes.disconnect()
      document.documentElement.style.overflowAnchor = ''
    }
  }, [box, on])
}
