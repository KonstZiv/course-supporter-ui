import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { Minimize } from 'lucide-react'
import { clsx } from 'clsx'
import { useT } from '../../i18n/LanguageContext'
import type { MessageKey } from '../../i18n/translate'
import type { FullScreen } from '../hooks/useFullScreen'
import { layDown, letTurn } from '../phoneTurn'

/** How long what has just come under the pointer takes no presses, in milliseconds. */
const DEAF_MS = 400

/**
 * The second press of two falls on what the first has put there: a video, which
 * it would stop, or "sign out" in the header. The keyboard works at once.
 */
function deafen(el: HTMLElement) {
  el.style.pointerEvents = 'none'
  window.setTimeout(() => (el.style.pointerEvents = ''), DEAF_MS)
}

/** Everything but the frame is out of reach of the focus and of a screen reader; call to undo. */
function silenceAround(frame: HTMLElement): () => void {
  const silenced: Element[] = []
  for (let el: Element = frame; el.parentElement && el !== document.body; el = el.parentElement) {
    for (const other of el.parentElement.children) {
      if (other === el || other.hasAttribute('inert')) continue
      other.setAttribute('inert', '')
      silenced.push(other)
    }
  }
  return () => silenced.forEach((el) => el.removeAttribute('inert'))
}

const topOf = (el: Element) => el.getBoundingClientRect().top

/** A block of a text at the top of its pane: how far from there it begins, and how tall it is. */
interface Reading {
  block: Element
  top: number
  height: number
}

function blockInView(pane: Element): Reading | null {
  const from = topOf(pane)
  for (const block of pane.querySelectorAll('h1,h2,h3,h4,p,li,pre,tr,img')) {
    const { top, bottom } = block.getBoundingClientRect()
    if (bottom > from) return { block, top: top - from, height: bottom - top }
  }
  return null
}

/** How far to scroll for the same words to be at ``from``: among lines of another length too. */
function wayBack({ block, top, height }: Reading, from: number): number {
  const now = block.getBoundingClientRect()
  // Begun above the pane: as great a part of it is read as before.
  return now.top - from - (top < 0 ? (top * (now.bottom - now.top)) / height : top)
}

/**
 * What a step shows — a video, slides, a text — in its place on the page, or over
 * the whole window. It is the same element in the same place of the document all
 * along, only its style changes: a player moved or made anew begins from the
 * start. Hence not a `<dialog>`; what one does by itself — the focus kept inside,
 * the page around inert, Esc — is done here.
 *
 * ``look``: a video and slides (``screen``) stand on a dark ground; a file the
 * browser shows itself (``file``) fills the window; a text (``text``) keeps the
 * length of its line and scrolls inside. The page behind scrolls along with it, so
 * a reload and closing find the same place in the text (`usePlace`).
 *
 * In the browser's own full screen a phone is laid on its side for what stands on
 * the dark ground, unless it is ``tall``.
 *
 * Without ``full`` — in a task — it is only what holds the material.
 */
export function MaterialFrame({
  full,
  lesson,
  purpose,
  look,
  tall = false,
  className,
  children,
}: {
  full?: FullScreen
  lesson?: string
  purpose: MessageKey
  look: 'screen' | 'file' | 'text'
  /** Taller than wide, where only its address tells: a YouTube short. */
  tall?: boolean
  className?: string
  children: ReactNode
}) {
  const t = useT()
  const nameId = useId()
  const open = full?.open === true
  const frame = full?.frame ?? null
  const opener = full?.opener
  const place = useRef<HTMLDivElement>(null)
  const pane = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const closer = useRef<HTMLButtonElement>(null)
  const size = useRef<{ width: number; height: number } | null>(null)
  const reading = useRef<Reading | null>(null)
  const isText = look === 'text'

  // The size on the page: the place keeps it while the frame is not in it.
  useLayoutEffect(() => {
    const el = place.current
    if (frame === null || open || el === null) return
    const sizes = new ResizeObserver(() => {
      // The browser takes the frame out of the page a moment before ``open`` does.
      if (document.fullscreenElement) return
      size.current = { width: el.offsetWidth, height: el.offsetHeight }
    })
    sizes.observe(el)
    return () => sizes.disconnect()
  }, [frame, open])

  useLayoutEffect(() => {
    const behind = place.current
    const text = content.current
    const scroller = pane.current
    if (!open || frame === null || !behind || !text || !scroller) return
    const button = opener?.current
    const listeners = new AbortController()
    const { signal } = listeners

    // And a window more: in the browser's full screen it is taller, and a page too
    // short for it would be scrolled away from the student's place.
    const hold = (height: number) => (behind.style.height = `calc(${height}px + 100vh)`)
    hold(size.current?.height ?? 0)
    frame.style.setProperty('--line', `${size.current?.width ?? behind.offsetWidth}px`)
    const bringBack = silenceAround(frame)
    document.documentElement.style.overflow = 'hidden'
    deafen(frame)
    // The arrows and the space bar scroll a text at once.
    ;(isText ? scroller : closer.current)?.focus({ preventScroll: true })

    reading.current = null
    const fit = () => hold(text.offsetHeight)
    const sizes = new ResizeObserver(fit)
    if (isText) {
      sizes.observe(text)
      let stoodAt = window.scrollY
      const inner = () => topOf(text) - topOf(scroller)
      const goAlong = () => (scroller.scrollTop += inner() - topOf(behind))
      const bringPage = () => {
        window.scrollBy({ top: topOf(behind) - inner(), behavior: 'instant' })
        stoodAt = window.scrollY
      }
      const onScroll = () => {
        reading.current = blockInView(scroller)
        bringPage()
      }
      const onPageScroll = () => {
        if (Math.abs(window.scrollY - stoodAt) < 1) return
        // Not from here: the page is being brought to its place after a reload.
        stoodAt = window.scrollY
        goAlong()
      }
      const onResize = () => {
        if (reading.current === null) return
        // A phone turned: the lines are of another length, the text at the top is not.
        fit()
        scroller.scrollTop += wayBack(reading.current, topOf(scroller))
        bringPage()
      }
      goAlong()
      scroller.addEventListener('scroll', onScroll, { passive: true, signal })
      window.addEventListener('scroll', onPageScroll, { passive: true, signal })
      window.addEventListener('resize', onResize, { signal })
    }

    return () => {
      listeners.abort()
      sizes.disconnect()
      const y = window.scrollY
      behind.style.height = ''
      document.documentElement.style.overflow = ''
      bringBack()
      deafen(document.body)
      button?.focus({ preventScroll: true })
      const toPlace = () => {
        if (!behind.isConnected) return
        if (reading.current === null) window.scrollTo({ top: y, behavior: 'instant' })
        else window.scrollBy({ top: wayBack(reading.current, 0), behavior: 'instant' })
      }
      toPlace()
      // Closed by "back". The window of the browser's full screen may be wider and
      // taller: the lines of the page are longer there, and the page shorter.
      if (document.fullscreenElement) {
        const left = () => {
          toPlace()
          // Until now the browser gave the focus to nothing outside its full screen.
          if (document.activeElement === document.body) button?.focus({ preventScroll: true })
        }
        document.exitFullscreen().then(left, () => undefined)
      }
    }
  }, [open, frame, opener, isText])

  const laid = useRef(false)
  useEffect(() => {
    if (!open) return
    return () => {
      if (laid.current) letTurn()
      laid.current = false
    }
  }, [open])

  const own = useRef(false)
  const dark = look === 'screen'
  useEffect(() => {
    if (!full || full.frame === null) return
    const shown = full.frame
    const lay = () => {
      if (!dark || laid.current || document.fullscreenElement !== shown) return
      laid.current = layDown(shown, tall)
    }
    const changed = () => {
      if (document.fullscreenElement === shown) {
        own.current = true
        // Granted only after the student had closed it.
        if (!full.wanted.current) document.exitFullscreen().catch(() => undefined)
        else lay()
      } else if (document.fullscreenElement === null && own.current) {
        own.current = false
        full.leave()
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (full.open && e.key === 'Escape') full.collapse()
    }
    document.addEventListener('fullscreenchange', changed)
    window.addEventListener('keydown', onKey)
    // By these the size of a slide and of a video is known; they do not bubble.
    shown.addEventListener('load', lay, true)
    shown.addEventListener('loadedmetadata', lay, true)
    return () => {
      shown.removeEventListener('load', lay, true)
      shown.removeEventListener('loadedmetadata', lay, true)
      document.removeEventListener('fullscreenchange', changed)
      window.removeEventListener('keydown', onKey)
    }
  }, [full, dark, tall])

  return (
    <div ref={place} className={className}>
      <div
        ref={full?.setFrame}
        role={open ? 'dialog' : undefined}
        aria-modal={open || undefined}
        aria-labelledby={open ? nameId : undefined}
        className={
          open
            ? clsx('fixed inset-0 z-50 flex flex-col', dark ? 'bg-ink text-white' : 'bg-canvas')
            : 'max-lg:max-h-[inherit]'
        }
      >
        {open && (
          // A phone on its side has no height for a row: the button lies over the
          // empty strip beside the material.
          <div
            className={clsx(
              `flex shrink-0 items-center justify-between gap-4 py-2 lg:px-9 lg:py-3.5
               pl-[max(1.25rem,env(safe-area-inset-left))] pr-[max(1.25rem,env(safe-area-inset-right))]
               pt-[max(0.5rem,env(safe-area-inset-top))]
               lying:absolute lying:left-[max(0.75rem,env(safe-area-inset-left))] lying:top-3 lying:z-10 lying:p-0`,
              !dark && 'border-b border-canvas-dark lying:border-0',
            )}
          >
            <p id={nameId} className="min-w-0 lg:flex lg:gap-3 lying:sr-only">
              <span className={clsx('block truncate', dark ? 'text-white/80' : 'text-ink-muted')}>
                {lesson}
              </span>{' '}
              <strong className="block truncate lg:shrink-0">{t(purpose)}</strong>
            </p>
            <button
              ref={closer}
              type="button"
              onClick={full?.collapse}
              className={clsx(
                'btn shrink-0 border border-canvas-dark bg-white text-navy hover:bg-canvas-dark lying:px-3',
                dark && 'focus-visible:outline-white lying:border-white/20 lying:bg-ink-light lying:text-white',
              )}
            >
              <Minimize size={20} aria-hidden />
              <span className="lying:sr-only">{t('portal.fullScreen.close')}</span>
            </button>
          </div>
        )}
        <div
          ref={pane}
          tabIndex={open && isText ? 0 : undefined}
          className={
            open
              ? clsx(
                  'min-h-0 flex-1',
                  isText
                    ? `overflow-y-auto overscroll-contain pl-5 pt-6 focus:outline-none
                       pr-[max(1.25rem,env(safe-area-inset-right))]
                       pb-[max(1.5rem,env(safe-area-inset-bottom))]`
                    : 'pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)]',
                  dark
                    ? 'pl-[env(safe-area-inset-left)]'
                    : 'lying:pl-[calc(env(safe-area-inset-left)+4.5rem)]',
                )
              : 'max-lg:max-h-[inherit]'
          }
        >
          <div
            ref={content}
            className={
              open
                ? isText
                  ? 'mx-auto w-full max-w-full lg:w-[var(--line)]'
                  : 'h-full'
                : 'max-lg:max-h-[inherit]'
            }
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  )
}
