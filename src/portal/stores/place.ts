import { STORAGE_KEYS } from '../../privacy/surface'

// Where the student was: the place in the text, the slide and the part of a task
// of every entry of this tab's history, how far they have watched each video, and
// the sections of a course they unfolded or folded. It lives in the tab's own storage — a reload and a tab the
// phone threw away keep it, another tab and the server never see it — and goes
// with the session (`stores/session.ts`). Where the browser keeps nothing, or
// what is kept cannot be read, there is simply no place to come back to.

const PLACES = STORAGE_KEYS.portalPlaces

/** The parts of a step whose work is a file (`TaskWork`). */
export const TASK_PARTS = ['task', 'submit', 'remarks'] as const
export type TaskPart = (typeof TASK_PARTS)[number]

/** Which part of a task is open, and the attempt whose result is; null — the newest. */
export interface TaskView {
  part: TaskPart
  attempt: string | null
}

export interface Place {
  /** How far the page is scrolled, in pixels. */
  y: number
  /** The slide shown, counted from 0. */
  slide: number
  /** Which opening of the page this is: the first entry it had in the history. */
  visit: string
  /** On a step whose work is a file. */
  view?: TaskView
}

interface Kept {
  /** By the key the router gives an entry of the history. */
  places: Record<string, Partial<Place> | undefined>
  /** Ids of the sections that stand otherwise than a course page shows them at first. */
  switched: string[]
  /**
   * Seconds watched, by the id of the material. Of this student only: a material
   * is the same for everyone, unlike an entry of the history, and another may
   * have signed in from another tab.
   */
  watched?: { student: string; seconds: Record<string, unknown> }
}

function read(): Kept {
  try {
    const kept = JSON.parse(sessionStorage.getItem(PLACES) ?? '{}') as Partial<Kept> | null
    return {
      places: { ...kept?.places },
      switched: Array.isArray(kept?.switched) ? kept.switched : [],
      watched: kept?.watched,
    }
  } catch {
    return { places: {}, switched: [] }
  }
}

function write(kept: Kept): void {
  try {
    sessionStorage.setItem(PLACES, JSON.stringify(kept))
  } catch {
    // Nothing is kept: the pages open at their beginning.
  }
}

export function placeOf(entry: string): Place | null {
  const { y, slide, visit, view } = read().places[entry] ?? {}
  if (typeof y !== 'number' || y < 0) return null
  return {
    y,
    slide: typeof slide === 'number' ? slide : 0,
    visit: visit ?? entry,
    view: view && TASK_PARTS.includes(view.part) ? view : undefined,
  }
}

export function keepPlace(entry: string, place: Place): void {
  const kept = read()
  write({ ...kept, places: { ...kept.places, [entry]: place } })
}

/** The second of a video or a recording the student stopped at; null — none is kept. */
export function watchedTo(student: string | null, materialId: string): number | null {
  const { watched } = read()
  const seconds = watched?.student === student ? watched?.seconds?.[materialId] : null
  return typeof seconds === 'number' && seconds > 0 ? seconds : null
}

/** Null — the next time it starts as if it had never been opened. */
export function keepWatched(student: string, materialId: string, seconds: number | null): void {
  const kept = read()
  const others = kept.watched?.student === student ? kept.watched.seconds : {}
  write({
    ...kept,
    watched: { student, seconds: { ...others, [materialId]: seconds ?? undefined } },
  })
}

export function isSwitched(sectionId: string): boolean {
  return read().switched.includes(sectionId)
}

export function keepSwitched(sectionId: string, switched: boolean): void {
  const kept = read()
  const others = kept.switched.filter((id) => id !== sectionId)
  write({ ...kept, switched: switched ? [...others, sectionId] : others })
}

export function forgetPlaces(): void {
  try {
    sessionStorage.removeItem(PLACES)
  } catch {
    // There was nothing to keep it in.
  }
}

/**
 * A key of its own for the address the document was loaded at, before the router
 * reads it. The router names only the entries it makes: every address typed,
 * opened in a new tab or followed from another site would be "default" to it, and
 * would find the place of another one. A reload and "back" find the key here.
 */
export function nameEntry(): void {
  const state = window.history.state as { key?: unknown } | null
  if (typeof state?.key === 'string') return
  const key = Math.random().toString(36).slice(2)
  window.history.replaceState({ ...state, key }, '')
}
