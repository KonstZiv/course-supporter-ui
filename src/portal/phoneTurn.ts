/** The smaller side of a phone is no longer than this, in pixels: the stylesheet's ``lying``. */
const PHONE_SIDE = 500

/** Not every browser has both, and the types of TypeScript know of neither. */
type Turning = { lock?: (to: 'landscape') => Promise<void>; unlock?: () => void } | undefined
const turning = () => window.screen.orientation as Turning

/** Whether what the frame shows is wider than tall; not yet, while its size is not known. */
function isWide(frame: HTMLElement, tall: boolean): boolean {
  const shown = frame.querySelector('img, video')
  if (shown instanceof HTMLImageElement) return shown.naturalWidth > shown.naturalHeight
  if (shown instanceof HTMLVideoElement) return shown.videoWidth > shown.videoHeight
  // The player of another site keeps its size to itself.
  return !tall
}

/**
 * Lays a phone on its side for a wide material in the browser's own full screen:
 * Android does, an iPhone and a computer refuse, and it stays as it is. Tells
 * whether it was asked to, so that ``letTurn`` undoes it.
 */
export function layDown(frame: HTMLElement, tall: boolean): boolean {
  const { width, height } = window.screen
  const lock = turning()?.lock
  if (Math.min(width, height) > PHONE_SIDE || !lock || !isWide(frame, tall)) return false
  lock.call(turning(), 'landscape').catch(() => undefined)
  return true
}

/** The phone turns again as the student holds it. */
export function letTurn(): void {
  turning()?.unlock?.()
}
