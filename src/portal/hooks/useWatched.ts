import { useCallback, useEffect, useMemo, useRef } from 'react'
import { keepWatched, watchedTo } from '../stores/place'
import { usePortalSession } from '../stores/session'

/** With less than this left, in seconds, a video is watched: it starts anew. */
const END = 10
/** While a video plays, its second is written down no more often than this, in milliseconds. */
const WRITE_EVERY = 5000

export interface Watched {
  /**
   * The second to go on from, or null: none is kept. ``length`` — where it is
   * known by now: the author may have put a shorter video in place of this one.
   */
  from: (length?: number) => number | null
  /** The player is at this second; ``length`` may be unknown (NaN, 0), as that of a live one. */
  at: (seconds: number, length: number) => void
  /** Written down at once: the video was stopped. */
  keep: () => void
  /** The next time, and now, it starts as if it had never been opened. */
  forget: () => void
}

/**
 * How far the student has watched one video or listened to one recording, for as
 * long as the tab and the session last. It is written down as they watch, when
 * they stop, leave the step or close the tab.
 */
export function useWatched(materialId: string): Watched {
  const heard = useRef<{ seconds: number; length: number } | null>(null)
  const keptAt = useRef(0)

  const keep = useCallback(() => {
    const { token, studentId } = usePortalSession.getState()
    // Signing out has just cleared what is kept.
    if (heard.current === null || token === null || studentId === null) return
    const { seconds, length } = heard.current
    keptAt.current = Date.now()
    keepWatched(studentId, materialId, length > 0 && length - seconds < END ? null : seconds)
  }, [materialId])

  useEffect(() => {
    window.addEventListener('pagehide', keep)
    // A phone throws a hidden tab away without a word.
    document.addEventListener('visibilitychange', keep)
    return () => {
      window.removeEventListener('pagehide', keep)
      document.removeEventListener('visibilitychange', keep)
      keep()
    }
  }, [keep])

  return useMemo(
    () => ({
      from: (length = 0) => {
        const seconds = watchedTo(usePortalSession.getState().studentId, materialId)
        return seconds !== null && length > 0 && length - seconds < END ? null : seconds
      },
      at: (seconds, length) => {
        // A player that is only being loaded stands at 0: that is not a place yet,
        // and must not take the place of the one it is on its way to.
        if (!(seconds >= 1)) return
        heard.current = { seconds, length }
        if (Date.now() - keptAt.current >= WRITE_EVERY) keep()
      },
      keep,
      forget: () => {
        heard.current = null
        const { studentId } = usePortalSession.getState()
        if (studentId !== null) keepWatched(studentId, materialId, null)
      },
    }),
    [keep, materialId],
  )
}
