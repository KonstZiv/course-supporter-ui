import { useCallback, useEffect, useRef, useState } from 'react'
import { portalApi, PortalApiError } from '../api/portalClient'
import type { PortalMaterialTreeNode } from '../types'

export type CourseTreeError = 'notfound' | 'soft'

/** How the pages now on screen read their course again, by its id. */
const onScreen = new Map<string, Set<() => void>>()

/**
 * For after a submission: the overlay is server-computed, so the tree is read
 * again (no optimistic local flip — that would drift). By whichever page shows
 * the course when the work has been sent: the student may have left the lesson
 * while the file was on its way.
 */
export function rereadCourse(rootId: string): void {
  onScreen.get(rootId)?.forEach((reread) => reread())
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

  // Only the answer to the latest request counts: an earlier one may come later.
  const latest = useRef(0)

  const read = useCallback(async () => {
    if (!rootId) return
    const request = ++latest.current
    try {
      const fresh = await portalApi.courseMaterials(rootId)
      if (request !== latest.current) return
      setTree(fresh)
      setError(null)
    } catch (err) {
      if (request !== latest.current) return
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

  return { tree, error }
}
