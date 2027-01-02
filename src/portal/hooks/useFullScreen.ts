import { useEffect, useRef, useState, type RefObject } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

export interface FullScreen {
  open: boolean
  /** The frame of the material the step shows (``MaterialFrame``); null — it shows none. */
  frame: HTMLElement | null
  setFrame: (frame: HTMLElement | null) => void
  /** The button that opens it: the focus comes back there. */
  opener: RefObject<HTMLButtonElement | null>
  expand: () => void
  collapse: () => void
  /** The browser's full screen is asked for, and the material not closed since. */
  wanted: RefObject<boolean>
  /** Collapse once the browser has left its own full screen. */
  leave: () => void
}

/**
 * The material of a step over the whole screen. Being open is an entry of the
 * history (its `state`), as for the list of steps (`LessonStepsOverlay`): "back"
 * and the phone's gesture close it and stay in the lesson, and a reload finds it
 * open. So everything that closes it goes back over that entry.
 */
export function useFullScreen(): FullScreen {
  const navigate = useNavigate()
  const location = useLocation()
  const open = (location.state as { full?: unknown } | null)?.full === true
  const [frame, setFrame] = useState<HTMLElement | null>(null)
  const opener = useRef<HTMLButtonElement>(null)
  // Until the address changes only this knows of the first of two presses.
  const left = useRef<typeof location>(null)

  // Not ``open``: the browser may answer before the page shows it.
  const wanted = useRef(false)
  useEffect(() => {
    if (open) return () => void (wanted.current = false)
  }, [open])

  const expand = () => {
    if (open || left.current === location) return
    left.current = location
    wanted.current = true
    // The browser's own full screen, while the press still counts for it. An
    // iPhone has none, and any browser may refuse: then the window is all of it.
    Promise.resolve(frame?.requestFullscreen?.()).catch(() => undefined)
    navigate(location, { state: { full: true } })
  }
  const leave = () => {
    if (!open || left.current === location) return
    left.current = location
    navigate(-1)
  }
  const collapse = () => {
    // Its end is heard by the frame, which then leaves: the page is put back at a
    // window of its own size.
    if (document.fullscreenElement) document.exitFullscreen().catch(leave)
    else leave()
  }
  return { open, frame, setFrame, opener, expand, collapse, wanted, leave }
}
