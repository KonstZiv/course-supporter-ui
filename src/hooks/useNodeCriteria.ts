import { useCallback, useEffect, useRef, useState } from 'react'
import { criteriaApi } from '../api/criteria'
import { ApiError } from '../api/client'
import type { NodeCriteriaView, NodeWithDocuments } from '../types/api'

/**
 * What of a section and its subsections bears on its criteria: which materials
 * there are, their processing phase and their role. Equal strings mean that a
 * re-read of the tree brought nothing to ask about.
 */
export function criteriaSignature(node: NodeWithDocuments): string {
  const parts: string[] = []
  const walk = (section: NodeWithDocuments) => {
    for (const m of section.authored_documents) {
      parts.push(
        `${m.id}:${m.processing_phase}:${m.material_role}:${m.task_type}`,
      )
    }
    section.children.forEach(walk)
  }
  walk(node)
  return parts.sort().join('|')
}

/**
 * The criteria of the open section. Read when another section is opened, when
 * `signature` or `revision` changes, and every 10 s while composing goes on.
 * `view` is null for a server without the route (404) and never another
 * section's.
 */
export function useNodeCriteria(
  nodeId: string | null,
  signature: string,
  revision: number,
) {
  const [answer, setAnswer] = useState<{
    nodeId: string
    view: NodeCriteriaView | null
  } | null>(null)
  const open = useRef(nodeId)
  // Answers are put on screen in the order they were asked for.
  const asked = useRef(0)
  const shown = useRef(0)

  useEffect(() => {
    open.current = nodeId
  }, [nodeId])

  /** Null when the section could not be read. */
  const read = useCallback(async () => {
    if (!nodeId) return null
    const request = ++asked.current
    const put = (view: NodeCriteriaView | null) => {
      if (open.current !== nodeId || request < shown.current) return
      shown.current = request
      setAnswer({ nodeId, view })
    }
    try {
      const view = await criteriaApi.readNode(nodeId)
      put(view)
      return view
    } catch (err) {
      // Any other failure leaves the screen as it was.
      if (err instanceof ApiError && err.status === 404) put(null)
      return null
    }
  }, [nodeId])

  useEffect(() => {
    void read()
  }, [read, signature, revision])

  /**
   * Composing was accepted: show it as going on, so that nothing is offered
   * again and the polling starts even if the next read fails.
   */
  const expectComposing = useCallback(
    (count: number) => {
      // Reads already on their way were asked for before the composing.
      shown.current = asked.current + 1
      setAnswer((prev) =>
        prev?.nodeId === nodeId && prev.view
          ? { nodeId, view: { ...prev.view, composing: count } }
          : prev,
      )
    },
    [nodeId],
  )

  const view = answer && answer.nodeId === nodeId ? answer.view : null

  const composing = (view?.composing ?? 0) > 0
  useEffect(() => {
    if (!composing) return
    const timer = setInterval(() => void read(), 10000)
    return () => clearInterval(timer)
  }, [composing, read])

  return { view, read, expectComposing }
}
