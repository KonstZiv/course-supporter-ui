import { create } from 'zustand'
import type { AuthoredDocumentSummary, NodeWithDocuments } from '../types/api'

function withDocument(
  node: NodeWithDocuments,
  id: string,
  changes: Partial<AuthoredDocumentSummary>,
): NodeWithDocuments {
  return {
    ...node,
    authored_documents: node.authored_documents.map((document) =>
      document.id === id ? { ...document, ...changes } : document,
    ),
    children: node.children.map((child) => withDocument(child, id, changes)),
  }
}

interface CourseState {
  tree: NodeWithDocuments | null
  selectedNodeId: string | null
  loading: boolean
  error: string | null
  setTree: (tree: NodeWithDocuments) => void
  setSelectedNodeId: (id: string | null) => void
  /** A change the server has taken, shown before any re-read brings it. */
  patchDocument: (id: string, changes: Partial<AuthoredDocumentSummary>) => void
  setLoading: (loading: boolean) => void
  setError: (error: string | null) => void
  reset: () => void
}

export const useCourseStore = create<CourseState>((set) => ({
  tree: null,
  selectedNodeId: null,
  loading: false,
  error: null,
  setTree: (tree) => set({ tree, error: null }),
  setSelectedNodeId: (id) => set({ selectedNodeId: id }),
  patchDocument: (id, changes) =>
    set(({ tree }) => ({ tree: tree && withDocument(tree, id, changes) })),
  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error, loading: false }),
  reset: () => set({ tree: null, selectedNodeId: null, loading: false, error: null }),
}))
