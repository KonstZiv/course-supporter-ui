import { STORAGE_KEYS } from '../../privacy/surface'

// What the student has begun for a task and not sent: the comment, the review
// language they picked, the ticks of a test. It lives in the tab's own storage,
// so a reload and a walk to another step keep it, and the server never sees it;
// it goes when the work is accepted and with the session (`stores/session.ts`).
// Files are not here: a browser does not give them back. Where nothing can be
// kept, or what is kept cannot be read, the forms open empty.

const DRAFTS = STORAGE_KEYS.portalDrafts

export interface Draft {
  note?: string
  /** The field's value: an ISO 639-3 code, or "" — "in the course language". */
  language?: string
  /** Ticks belong to the version of the test they were given to. */
  test?: { version: string; ticked: Record<string, string[]> }
}

type Tasks = Record<string, Draft | undefined>

/**
 * Of this student only: signed out in another tab and in as someone else, this
 * tab still holds what the one before them wrote.
 */
function read(student: string): Tasks {
  try {
    const kept = JSON.parse(sessionStorage.getItem(DRAFTS) ?? 'null') as {
      student?: unknown
      tasks?: Tasks
    } | null
    return kept?.student === student ? { ...kept.tasks } : {}
  } catch {
    return {}
  }
}

function write(student: string, tasks: Tasks): void {
  try {
    sessionStorage.setItem(DRAFTS, JSON.stringify({ student, tasks }))
  } catch {
    // Nothing is kept: the form goes on without it.
  }
}

const isLabels = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((label) => typeof label === 'string')

// On its way to the server, as it was kept when it left. In memory: a reload
// breaks the sending off, and the draft is the student's again.
const sending = new Map<string, string>()
const keyOf = (student: string, task: string) => `${student} ${task}`

export function draftOf(student: string | null, task: string | null): Draft {
  if (student === null || task === null) return {}
  const kept = read(student)[task]
  // Gone to another step and back meanwhile: what is sent is not begun again.
  if (kept && JSON.stringify(kept) === sending.get(keyOf(student, task))) return {}
  const { note, language, test } = kept ?? {}
  return {
    note: typeof note === 'string' ? note : undefined,
    language: typeof language === 'string' ? language : undefined,
    test:
      typeof test?.version === 'string'
        ? {
            version: test.version,
            ticked: Object.fromEntries(
              Object.entries(test.ticked ?? {}).filter(([, labels]) => isLabels(labels)),
            ),
          }
        : undefined,
  }
}

/** Keeps a part of the draft beside the others; an empty comment, or undefined, is none. */
export function keepDraft(student: string | null, task: string | null, part: Draft): void {
  if (student === null || task === null) return
  const draft = { ...draftOf(student, task), ...part }
  draft.note ||= undefined
  const begun = Object.values(draft).some((value) => value !== undefined)
  write(student, { ...read(student), [task]: begun ? draft : undefined })
}

/**
 * The draft leaves with the work; call the result when the server has answered.
 * Accepted, it is forgotten, but not what the student has begun since; refused, it
 * is there again under that.
 */
export function sendDraft(
  student: string | null,
  task: string | null,
): (accepted: boolean) => void {
  if (student === null || task === null) return () => {}
  const sent = read(student)[task]
  if (!sent) return () => {}
  const key = keyOf(student, task)
  const text = JSON.stringify(sent)
  sending.set(key, text)
  return (accepted) => {
    sending.delete(key)
    const kept = read(student)
    const now = kept[task]
    if (!now) return // taken back, or signed out
    const same = JSON.stringify(now) === text
    if (accepted && same) write(student, { ...kept, [task]: undefined })
    if (!accepted && !same) write(student, { ...kept, [task]: { ...sent, ...now } })
  }
}

export function forgetDrafts(): void {
  try {
    sessionStorage.removeItem(DRAFTS)
  } catch {
    // There was nothing to keep it in.
  }
}
