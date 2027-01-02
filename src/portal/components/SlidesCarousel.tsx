import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as FingerEvent,
} from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { clsx } from 'clsx'
import { useT } from '../../i18n/LanguageContext'

/** How far a finger goes to turn a slide, in pixels. */
const TURN = 40
/** A move begun this near the edge of the screen is the browser's: "back" on an iPhone. */
const EDGE = 24

/** Whether the page is made larger with two fingers; where the browser does not say, it is not. */
function useEnlarged(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const view = window.visualViewport
      view?.addEventListener('resize', changed)
      return () => view?.removeEventListener('resize', changed)
    },
    () => (window.visualViewport?.scale ?? 1) > 1.01,
  )
}

// Presentation slides carousel (Phase 6 / T4b, c2, ratify Q1). Prev/next +
// "K / N" counter over the ordered presigned-GET WebP renders. The caller
// guards the empty (pre-T3) case with a placeholder, so ``slides`` is non-empty.
// It opens at ``first`` — the slide the student left — while there is such a
// slide, and reports every turn. Over the whole screen (``full``) a slide is as
// large as fits, and the arrow keys turn them wherever the focus is.
//
// A finger turns them too. What it does down the page and two fingers do is the
// browser's (``touch-pan-y touch-pinch-zoom``): a move it takes for itself ends in
// ``pointercancel``. While the page is enlarged every move is, to go about it.
export function SlidesCarousel({
  slides,
  first = 0,
  onSlide,
  onBroken,
  full = false,
}: {
  slides: string[]
  first?: number
  onSlide?: (index: number) => void
  /** Whether the slide on screen has not come. */
  onBroken?: (broken: boolean) => void
  full?: boolean
}) {
  const [index, setIndex] = useState(slides[first] === undefined ? 0 : first)
  const enlarged = useEnlarged()
  const touched = useRef<{ x: number; y: number } | null>(null)
  // Held here, or the browser may let go of it before its turn comes.
  const ahead = useRef<HTMLImageElement>(null)
  const turnTo = (next: number) => {
    if (slides[next] === undefined) return
    setIndex(next)
    onSlide?.(next)
  }
  useEffect(() => {
    if (!full) return
    const onKey = (e: KeyboardEvent) => {
      // With Alt or ⌘ an arrow is the browser's "back".
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
      const next = index + (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0)
      if (next === index || slides[next] === undefined) return
      setIndex(next)
      onSlide?.(next)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [full, index, slides, onSlide])
  const t = useT()
  const current = slides[index]
  if (current === undefined) return null

  const onPointerDown = ({ pointerType, isPrimary, clientX: x, clientY: y }: FingerEvent) => {
    const atEdge = x < EDGE || x > window.innerWidth - EDGE
    // A second finger is not primary: the two together turn nothing.
    const turns = pointerType !== 'mouse' && isPrimary && !enlarged && !atEdge
    touched.current = turns ? { x, y } : null
  }
  const onPointerUp = ({ clientX, clientY }: FingerEvent) => {
    const from = touched.current
    touched.current = null
    if (from === null) return
    const aside = clientX - from.x
    if (Math.abs(aside) < TURN || Math.abs(aside) <= Math.abs(clientY - from.y)) return
    turnTo(aside < 0 ? index + 1 : index - 1)
  }
  const loadNext = () => {
    const next = slides[index + 1]
    if (next !== undefined) (ahead.current = new Image()).src = next
  }

  // On a phone on its side the slide takes the whole height, and these lie over it:
  // on the dark strips beside it where there are any, clear of the notch.
  const over = 'lying:absolute lying:bg-ink/70'
  const arrow = full
    ? `btn btn-sm border border-white/40 text-white hover:bg-white/10 focus-visible:outline-white
       disabled:opacity-40 ${over} lying:top-1/2 lying:h-11 lying:w-11 lying:-translate-y-1/2 lying:p-0`
    : 'btn-secondary btn-sm disabled:opacity-40'

  return (
    <div
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => void (touched.current = null)}
      className={clsx(
        enlarged ? 'touch-auto' : 'touch-pan-y touch-pinch-zoom',
        // The frame keeps clear of the strip at the bottom of an iPhone; a slide need not.
        full &&
          'flex h-full flex-col lying:relative lying:h-[calc(100%+env(safe-area-inset-bottom))]',
      )}
    >
      <img
        src={current}
        alt={t('portal.slides.alt', { n: String(index + 1) })}
        onLoad={() => {
          onBroken?.(false)
          loadNext()
        }}
        onError={() => onBroken?.(true)}
        className={
          full
            ? 'min-h-0 w-full flex-1 object-contain'
            : 'w-full rounded-2xl border border-canvas-dark/40 bg-canvas'
        }
      />
      {/* Arrows, not words: the words "back" and "next" are the lesson's, right below. */}
      <div
        className={clsx('flex items-center justify-center gap-4', full ? 'py-3 lying:p-0' : 'mt-3')}
      >
        <button
          onClick={() => turnTo(index - 1)}
          disabled={index === 0}
          aria-label={t('portal.slides.previous')}
          className={clsx(arrow, full && 'lying:left-[max(0px,calc(0.5rem-env(safe-area-inset-left)))]')}
        >
          <ChevronLeft size={20} />
        </button>
        <span
          className={clsx(
            'text-sm tabular-nums',
            full
              ? `text-white ${over} lying:bottom-[max(0.5rem,env(safe-area-inset-bottom))]
                 lying:right-[max(0px,calc(0.5rem-env(safe-area-inset-right)))] lying:rounded-lg lying:px-2`
              : 'text-ink-muted',
          )}
        >
          {index + 1} / {slides.length}
        </span>
        <button
          onClick={() => turnTo(index + 1)}
          disabled={index === slides.length - 1}
          aria-label={t('portal.slides.next')}
          className={clsx(
            arrow,
            full && 'lying:right-[max(0px,calc(0.5rem-env(safe-area-inset-right)))]',
          )}
        >
          <ChevronRight size={20} />
        </button>
      </div>
    </div>
  )
}
