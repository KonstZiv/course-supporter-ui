import { useEffect, useRef, useState } from 'react'
import { useServiceStatus } from '../../serviceStatus/store'

/** For a failure of the same moment to reach the page. In milliseconds, as the rest. */
const SETTLE = 1000
/**
 * Were one address out of order, the answers of the others would call the server back at
 * once, without end. So one reading is at least this long after another, and each time
 * twice as long, up to ``MOST``.
 */
const PAUSE = 10_000
const MOST = 2 * 60_000

/** Calls ``read`` when the server is back: what the page shows is read anew, and the page itself stays. */
export function useOnRecovery(read: () => void) {
  const count = useServiceStatus((s) => s.recoveryCount)
  const latest = useRef(read)
  const last = useRef({ count, at: -MOST, pause: PAUSE })
  useEffect(() => {
    latest.current = read
  }, [read])
  useEffect(() => {
    if (count === last.current.count) return
    last.current.count = count
    const { at, pause } = last.current
    const timer = window.setTimeout(() => {
      last.current = { count, at: Date.now(), pause: Math.min(2 * pause, MOST) }
      latest.current()
    }, Math.max(SETTLE, at + pause - Date.now()))
    return () => window.clearTimeout(timer)
  }, [count])
}

/** For an effect that reads: another number once the server is back, if what it read for is ``missing``. */
export function useRetry(missing: boolean): number {
  const [tries, setTries] = useState(0)
  useOnRecovery(() => {
    if (missing) setTries((n) => n + 1)
  })
  return tries
}
