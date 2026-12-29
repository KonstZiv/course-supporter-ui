import { useMemo } from 'react'
import { draftOf, keepDraft, sendDraft, type Draft } from '../stores/draft'
import { usePortalSession } from '../stores/session'

/**
 * The draft of a task of the student signed in; null — a form that keeps none.
 * The session is asked at each call and not watched: signing out clears what is
 * kept, and must not wake a form that is about to go.
 */
export function useDraft(taskId: string | null) {
  return useMemo(() => {
    const student = () => usePortalSession.getState().studentId
    return {
      begun: () => draftOf(student(), taskId),
      keep: (part: Draft) => keepDraft(student(), taskId, part),
      send: () => sendDraft(student(), taskId),
    }
  }, [taskId])
}
