import { useCallback, useEffect, useRef, useState } from 'react'
import { portalApi, PortalApiError } from '../api/portalClient'
import type { PortalMaterialTreeNode } from '../types'
import { useOnRecovery } from './useOnRecovery'

export type CourseTreeError = 'notfound' | 'soft'

/** How the pages now on screen read their course again, by its id. */
const onScreen = new Map<string, Set<(quiet: boolean, onMissed?: () => void) => void>>()

/**
 * For after a submission: the overlay is server-computed, so the tree is read
 * again (no optimistic local flip — that would drift). By whichever page shows
 * the course when the work has been sent: the student may have left the lesson
 * while the file was on its way.
 *
 * ``quiet`` — for what the student has not asked for, the mark of a material just
 * opened: that it could not be read is not said. ``onMissed`` — called when this
 * reading has brought nothing to the screen.
 */
export function rereadCourse(rootId: string, quiet = false, onMissed?: () => void): void {
  onScreen.get(rootId)?.forEach((reread) => reread(quiet, onMissed))
}

/**
 * A course with its materials: one call returns the whole curated subtree. A
 * foreign / unenrolled / unknown course is one generic 404 on the backend →
 * `notfound`. Reading it again (`rereadCourse`) does NOT blank the tree, so the
 * page updates in place without a flash.
 */
export function useCourseTree(rootId: string | undefined) {
  const [tree, setTree] = useState<PortalMaterialTreeNode | null>(null)
  const [error, setError] = useState<CourseTreeError | null>(null)

  // An answer may come after that to a later request, and is then out of date. A
  // quiet request puts nothing out of date until it is answered: were it to fail,
  // the course after a submission would be lost with nothing said.
  const asked = useRef(0)
  const upToDate = useRef(0)

  const read = useCallback(async (quiet = false, onMissed?: () => void) => {
    if (!rootId) return
    const request = ++asked.current
    if (!quiet) upToDate.current = request
    try {
      const fresh = await portalApi.courseMaterials(rootId, quiet)
      if (request < upToDate.current) return onMissed?.()
      upToDate.current = request
      setTree(fresh)
      setError(null)
    } catch (err) {
      onMissed?.()
      if (request < upToDate.current || quiet) return
      if (err instanceof PortalApiError && err.status === 401) return // centralised
      setError(err instanceof PortalApiError && err.status === 404 ? 'notfound' : 'soft')
    }
  }, [rootId])

  useEffect(() => {
    setTree(null)
    setError(null)
    void read()
    if (!rootId) return
    const pages = onScreen.get(rootId) ?? new Set()
    onScreen.set(rootId, pages.add(read))
    return () => {
      pages.delete(read)
      if (pages.size === 0) onScreen.delete(rootId)
    }
  }, [rootId, read])

  useOnRecovery(() => void read(tree !== null))

  return { tree, error }
}
