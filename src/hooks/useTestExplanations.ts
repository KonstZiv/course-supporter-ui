import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../api/client'
import { testsApi } from '../api/tests'
import type { TestExplanationsView } from '../types/api'

const POLL_INTERVAL_MS = 10000

/** Whether some language is being written now. */
export function isWriting(view: TestExplanationsView | null): boolean {
  return Boolean(
    view?.languages.some((entry) => entry.status === 'in_progress'),
  )
}

/**
 * The explanations of the open test by language. Read when another test is
 * opened, when `revision` changes, and every 10 s while a language is being
 * written. `view` is null for a test not saved, for a server without the route
 * (404) and until the first answer, and never another test's.
 */
export function useTestExplanations(
  documentId: string | null,
  revision: string,
) {
  const [answer, setAnswer] = useState<{
    documentId: string
    view: TestExplanationsView | null
  } | null>(null)
  const open = useRef(documentId)
  // Answers are put on screen in the order they were asked for.
  const asked = useRef(0)
  const shown = useRef(0)

  useEffect(() => {
    open.current = documentId
  }, [documentId])

  const put = useCallback(
    (id: string, request: number, view: TestExplanationsView | null) => {
      if (open.current !== id || request < shown.current) return
      shown.current = request
      setAnswer({ documentId: id, view })
    },
    [],
  )

  /** Null when the explanations could not be read. */
  const read = useCallback(async () => {
    if (!documentId) return null
    const request = ++asked.current
    try {
      const view = await testsApi.explanations(documentId)
      put(documentId, request, view)
      return view
    } catch (err) {
      // Any other failure leaves the screen as it was.
      if (err instanceof ApiError && err.status === 404) {
        put(documentId, request, null)
      }
      return null
    }
  }, [documentId, put])

  /** An order's answer: newer than every read on its way. */
  const accept = useCallback(
    (view: TestExplanationsView) => {
      if (documentId) put(documentId, ++asked.current, view)
    },
    [documentId, put],
  )

  useEffect(() => {
    void read()
  }, [read, revision])

  const view =
    answer && answer.documentId === documentId ? answer.view : null

  const writing = isWriting(view)
  useEffect(() => {
    if (!writing) return
    const timer = setInterval(() => void read(), POLL_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [writing, read])

  return { view, read, accept }
}
