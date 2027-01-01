import { useEffect, useRef } from 'react'
import { PortalApiError } from '../api/portalClient'

/** While a review is awaited its list is read this often; after ``LONG`` — ``SELDOM``. In milliseconds. */
const OFTEN = 10_000
const SELDOM = 30_000
const LONG = 5 * 60_000
/** A phone that changes its network may leave a request without an answer for good: it is given this long. */
const LOST = 60_000

/**
 * What a reading that failed leaves: ``awaited`` — it was quiet, and asking again may
 * help; ``ended`` — it was quiet, and the session is over; ``final`` — any other.
 */
export type Failure = 'awaited' | 'ended' | 'final'
export function failureOf(err: unknown, quiet: boolean): Failure {
  if (!quiet) return 'final'
  if (!(err instanceof PortalApiError)) return 'awaited'
  if (err.status === 401) return 'ended'
  return err.status === 429 || err.status >= 500 ? 'awaited' : 'final'
}

/**
 * While ``waiting``: ``read`` is called again and again, the next time once it has
 * answered or failed, or is ``LOST``. Never in a tab out of view; at once when the
 * student comes back to it, even if an answer is still awaited: a phone may have cut
 * it off.
 */
export function useReviewWait(waiting: boolean, read: () => Promise<unknown>) {
  const latest = useRef(read)
  useEffect(() => {
    latest.current = read
  }, [read])

  useEffect(() => {
    if (!waiting) return
    const since = Date.now()
    let timer: number | undefined
    let asked = 0
    const wait = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(look, Date.now() - since < LONG ? OFTEN : SELDOM)
    }
    const look = () => {
      window.clearTimeout(timer)
      if (document.visibilityState !== 'visible') return
      const request = ++asked
      timer = window.setTimeout(look, LOST)
      void latest.current().finally(() => {
        if (request === asked) wait()
      })
    }
    wait()
    document.addEventListener('visibilitychange', look)
    return () => {
      asked++ // what is on its way starts no more waiting
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [waiting])
}
