import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { clsx } from 'clsx'
import { useT } from '../../i18n/LanguageContext'

// Presentation slides carousel (Phase 6 / T4b, c2, ratify Q1). Prev/next +
// "K / N" counter over the ordered presigned-GET WebP renders. The caller
// guards the empty (pre-T3) case with a placeholder, so ``slides`` is non-empty.
// It opens at ``first`` — the slide the student left — while there is such a
// slide, and reports every turn. Over the whole screen (``full``) a slide is as
// large as fits, and the arrow keys turn them wherever the focus is.
export function SlidesCarousel({
  slides,
  first = 0,
  onSlide,
  full = false,
}: {
  slides: string[]
  first?: number
  onSlide?: (index: number) => void
  full?: boolean
}) {
  const [index, setIndex] = useState(slides[first] === undefined ? 0 : first)
  const turnTo = (next: number) => {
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
  const arrow = full
    ? 'btn btn-sm border border-white/40 text-white hover:bg-white/10 focus-visible:outline-white disabled:opacity-40'
    : 'btn-secondary btn-sm disabled:opacity-40'

  return (
    <div className={full ? 'flex h-full flex-col' : undefined}>
      <img
        src={current}
        alt={t('portal.slides.alt', { n: String(index + 1) })}
        className={
          full
            ? 'min-h-0 w-full flex-1 object-contain'
            : 'w-full rounded-2xl border border-canvas-dark/40 bg-canvas'
        }
      />
      {/* Arrows, not words: the words "back" and "next" are the lesson's, right below. */}
      <div
        className={clsx(
          'flex items-center justify-center gap-4',
          full ? 'py-3 lying:pt-1.5' : 'mt-3',
        )}
      >
        <button
          onClick={() => turnTo(index - 1)}
          disabled={index === 0}
          aria-label={t('portal.slides.previous')}
          className={arrow}
        >
          <ChevronLeft size={20} />
        </button>
        <span className={clsx('text-sm tabular-nums', full ? 'text-white' : 'text-ink-muted')}>
          {index + 1} / {slides.length}
        </span>
        <button
          onClick={() => turnTo(index + 1)}
          disabled={index === slides.length - 1}
          aria-label={t('portal.slides.next')}
          className={arrow}
        >
          <ChevronRight size={20} />
        </button>
      </div>
    </div>
  )
}
