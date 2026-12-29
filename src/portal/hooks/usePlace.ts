import { useLayoutEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import {
  isSwitched,
  keepPlace,
  keepSwitched,
  placeOf,
  type Place,
  type TaskView,
} from '../stores/place'
import { usePortalSession } from '../stores/session'

/** How long a page that is still too short may stay so before it is taken as whole. */
const SETTLED_MS = 1000

/**
 * What stands on a page where its content is not, yet or at all: "loading", or
 * the word that it could not be read. Such a page is not whole, however long it
 * stays so, and what it says is at its top.
 */
const ABSENT = '[data-absent]'

/** A page the student has open, and where they are in it — or are being brought back to. */
interface OpenPage extends Place {
  /** Come back to — reload, "back", "forward" — and not opened anew by a link. */
  returned: boolean
  /** Its content is still arriving, and the student has not taken it over themselves. */
  bringing: boolean
}

function openPage(entry: string, kept: Place | null): OpenPage {
  const returned = kept !== null
  return { y: 0, slide: 0, visit: entry, ...kept, returned, bringing: returned }
}

/**
 * Keeps the reader's place on the page that calls it, and brings them back to
 * it. What tells a return from an opening is the entry of the history
 * (`location.key`): a link always makes a new one, which has no place kept; a
 * reload, "back" and "forward" come to one that has. An entry made on the same
 * page (the list of steps opened over it) belongs to the same visit and takes the
 * page's place along; another visit of the same address has a place of its own.
 *
 * The browser's own restoring is off here: it tries once, before the content has
 * come. The content comes in pieces — the course, the text, diagrams, pictures —
 * so the page is put to its place again at every change of its height, until the
 * student scrolls, or presses something there.
 */
export function usePlace() {
  const { key, pathname } = useLocation()
  const [page, setPage] = useState(() => openPage(key, placeOf(key)))
  const [at, setAt] = useState({ key, pathname })
  if (at.key !== key || at.pathname !== pathname) {
    setAt({ key, pathname })
    const kept = placeOf(key)
    if (at.pathname !== pathname || (kept !== null && kept.visit !== page.visit)) {
      setPage(openPage(key, kept))
    }
  }

  // Layout effects: their cleanup runs before the browser can scroll a page
  // that has just become shorter, and take that for the reader's place.
  useLayoutEffect(() => {
    // Any page begins at its top, and one come back to is brought to its place
    // from there. ``instant``: the smooth scrolling of the stylesheet would carry
    // the reader through the page they have left.
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [page])

  useLayoutEffect(() => {
    const root = document.documentElement
    let height = root.scrollHeight
    let stoodAt = window.scrollY
    let settled: number | undefined
    let stood = false
    let leaving = false
    const listeners = new AbortController()
    const { signal } = listeners

    const keep = () => {
      // Signing out has just cleared what is kept.
      if (usePortalSession.getState().token === null) return
      keepPlace(key, { y: page.y, slide: page.slide, visit: page.visit, view: page.view })
    }
    const stand = () => {
      window.scrollTo({ top: page.y, behavior: 'instant' })
      stoodAt = window.scrollY
      stood = true
    }
    const settle = () => {
      if (document.querySelector(ABSENT)) settled = window.setTimeout(settle, SETTLED_MS)
      else if (page.bringing) stand()
    }
    const bring = () => {
      window.clearTimeout(settled)
      if (!page.bringing) return
      height = root.scrollHeight
      stoodAt = window.scrollY
      if (height - window.innerHeight >= page.y - 1) stand()
      else settled = window.setTimeout(settle, SETTLED_MS)
    }
    const onScroll = () => {
      // "Back" is on its way: the browser may already show the other entry's place.
      if (leaving) return
      // Not the student: our own step, or the browser's after a change of height.
      const own = Math.abs(window.scrollY - stoodAt) < 1 || root.scrollHeight !== height
      if (page.bringing && own) return
      page.bringing = false
      page.y = window.scrollY
    }
    const onPress = () => {
      // At their place they go on with the page: what they fold there and unfold
      // changes its height too. Before it, a tap is only impatience.
      if (stood) page.bringing = false
    }

    window.history.scrollRestoration = 'manual'
    const sizes = page.bringing ? new ResizeObserver(bring) : null
    sizes?.observe(document.body)
    window.addEventListener('scroll', onScroll, { passive: true, signal })
    window.addEventListener('pointerdown', onPress, { signal })
    window.addEventListener('keydown', onPress, { signal })
    window.addEventListener('popstate', () => (leaving = true), { signal })
    window.addEventListener('pagehide', keep, { signal })
    // A phone throws a hidden tab away without a word.
    document.addEventListener('visibilitychange', keep, { signal })
    return () => {
      keep()
      listeners.abort()
      window.clearTimeout(settled)
      sizes?.disconnect()
      // By now this is the entry of the next page.
      window.history.scrollRestoration = 'auto'
    }
  }, [page, key])

  const keepSlide = (slide: number) => void (page.slide = slide)
  const keepView = (view: TaskView) => {
    // Another part, or another attempt, is another text: the place still being
    // brought back is not in it. (An attempt named after none is the newest, listed.)
    const { part, attempt } = page.view ?? view
    if (part !== view.part || (attempt ?? view.attempt) !== view.attempt) page.bringing = false
    page.view = view
  }
  const { visit, returned, slide, view } = page
  return { visit, returned, slide, keepSlide, view, keepView }
}

/** Whether the student switched a section from how it stands at first, while this tab is open. */
export function useSwitched(sectionId: string): [boolean, () => void] {
  const [switched, setSwitched] = useState(() => isSwitched(sectionId))
  const toggle = () => {
    keepSwitched(sectionId, !switched)
    setSwitched(!switched)
  }
  return [switched, toggle]
}
