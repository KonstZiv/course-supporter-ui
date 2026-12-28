import { useCallback, useEffect, useState } from 'react'
import { portalApi, PortalApiError } from '../api/portalClient'
import type { PortalMaterialTreeNode } from '../types'

export type CourseTreeError = 'notfound' | 'soft'

/**
 * A course with its materials: one call returns the whole curated subtree. A
 * foreign / unenrolled / unknown course is one generic 404 on the backend →
 * `notfound`.
 *
 * `reload` is for after a submission: the overlay is server-computed, so the
 * tree is read again (no optimistic local flip — that would drift). It does NOT
 * blank the tree, so the page updates in place without a flash.
 */
export function useCourseTree(rootId: string | undefined) {
  const [tree, setTree] = useState<PortalMaterialTreeNode | null>(null)
  const [error, setError] = useState<CourseTreeError | null>(null)

  const reload = useCallback(async () => {
    if (!rootId) return
    try {
      setTree(await portalApi.courseMaterials(rootId))
      setError(null)
    } catch (err) {
      if (err instanceof PortalApiError && err.status === 401) return // centralised
      setError(err instanceof PortalApiError && err.status === 404 ? 'notfound' : 'soft')
    }
  }, [rootId])

  useEffect(() => {
    setTree(null)
    setError(null)
    void reload()
  }, [reload])

  return { tree, error, reload }
}
