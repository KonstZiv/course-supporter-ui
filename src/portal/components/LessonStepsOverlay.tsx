import { useEffect, useRef, type MouseEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ChevronRight, List } from 'lucide-react'
import { useT } from '../../i18n/LanguageContext'
import type { Lesson } from '../lessons'
import { LessonStepList } from './LessonStepList'

/** How long the rows of a list just opened take no taps, in milliseconds. */
const DEAF_MS = 400

/**
 * On a phone: the button that opens the steps of the lesson, and the steps over
 * the whole page. A `<dialog>` shown as a modal keeps the focus inside, the page
 * under it inert, and closes on Esc by itself.
 *
 * Being open is an entry of the history (its `state`), because the browser's own
 * "back" closes a dialog on Android only, and not in every browser there; on an
 * iPhone it would leave the lesson. So everything that closes the list goes back
 * over that entry, and a step chosen replaces it.
 *
 * A second tap on the button falls on the row that has come under the finger. So
 * the rows take no tap begun in the first moments; the keyboard and the cross
 * work at once.
 */
export function LessonStepsOverlay({
  lesson,
  current,
  addressOf,
}: {
  lesson: Lesson
  current: number
  addressOf: (materialId: string) => string
}) {
  const t = useT()
  const navigate = useNavigate()
  const location = useLocation()
  const open = (location.state as { steps?: unknown } | null)?.steps === true
  const dialog = useRef<HTMLDialogElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const openedAt = useRef<typeof location>(null)
  const shownAt = useRef(0)
  const pressedAt = useRef<number | null>(null)

  useEffect(() => {
    const list = dialog.current
    if (list === null) return
    if (!open) {
      if (list.open) list.close()
      return
    }
    if (!list.open) list.showModal()
    shownAt.current = performance.now()
    pressedAt.current = null
    list.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' })
    // A modal stops the clicks on the page under it, not its scrolling.
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.documentElement.style.overflow = ''
    }
  }, [open])

  const openList = () => {
    // Pressed again before the list is over the button: one entry is enough, as
    // closing the list goes back over one. Until the address changes only the
    // ref knows of the first press; from then until the list shows, `open` does.
    if (open || openedAt.current === location) return
    openedAt.current = location
    navigate(location, { state: { steps: true } })
  }

  const dropEarlyTap = (e: MouseEvent) => {
    // ``detail`` is 0 for a click that no pointer made. A tap begun on the button
    // has no press here: it is as early as its click.
    if (e.detail === 0 || !(e.target as Element).closest('a')) return
    if ((pressedAt.current ?? e.timeStamp) - shownAt.current >= DEAF_MS) return
    e.preventDefault()
    e.stopPropagation()
  }

  return (
    <>
      <button
        ref={opener}
        type="button"
        onClick={openList}
        className="mt-5 flex w-full items-center gap-3 rounded-xl border border-canvas-dark bg-white px-4 py-3 text-left font-semibold text-ink lg:hidden"
      >
        <List size={20} className="shrink-0" aria-hidden />
        <span className="min-w-0 flex-1">
          {t('portal.lesson.allSteps', { count: lesson.steps.length })}
        </span>
        <ChevronRight size={20} className="shrink-0" aria-hidden />
      </button>
      <dialog
        ref={dialog}
        aria-label={t('portal.lesson.stepsTitle')}
        onPointerDownCapture={(e) => (pressedAt.current = e.timeStamp)}
        onClickCapture={dropEarlyTap}
        onClose={() => {
          // Not left to the effect: it waits for the history to leave the list.
          document.documentElement.style.overflow = ''
          // Safari does not focus a button when it is pressed, so the dialog
          // has nothing there to give the focus back to.
          opener.current?.focus({ preventScroll: true })
          if (open) navigate(-1)
        }}
        className="m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto overscroll-contain bg-white pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
      >
        {open && (
          <LessonStepList
            lesson={lesson}
            current={current}
            addressOf={addressOf}
            onClose={() => dialog.current?.close()}
          />
        )}
      </dialog>
    </>
  )
}
