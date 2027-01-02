import { useEffect, useCallback, useState, useRef, type DragEvent } from 'react'
import { useParams, useSearchParams, Link } from 'react-router-dom'
import { nodesApi } from '../api/nodes'
import { summaryApi, uncoveredStaleDetail } from '../api/node-summary'
import { ApiError } from '../api/client'
import { useCourseStore } from '../stores/course'
import { useWorkListStore } from '../stores/workList'
import { CourseCanvas } from '../components/flow/CourseCanvas'
import { NodeDetailPanel } from '../components/flow/NodeDetailPanel'
import { RunStatePanel } from '../components/flow/RunStatePanel'
import { RejectionNotice } from '../components/flow/RejectionNotice'
import { SummaryModal } from '../components/flow/SummaryModal'
import { MethodistRunDialog } from '../components/flow/MethodistRunDialog'
import { ArrowLeft, Loader2, AlertTriangle, Pencil, Check, X, BarChart3 } from 'lucide-react'
import { LanguageSelect, LanguageBadge } from '../components/ui/LanguageSelect'
import { EnrollmentLinkControl } from '../components/course/EnrollmentLinkControl'
import { findNode } from '../utils/tree'
import type { UncoveredStaleNodesDetail } from '../types/api'
import { useT } from '../i18n/LanguageContext'

// One bottom-right slot, mutually exclusive: a polled run, OR a 422 rejection
// (returned before any job exists). Local to the page — never Zustand
// (Інваріант 1). Does not survive node navigation / reload by design
// (DD-3.2.5a-A).
type GenerationSlot =
  | { kind: 'run'; jobId: string; nodeTitle: string }
  | {
      kind: 'rejection'
      detail: UncoveredStaleNodesDetail
      nodeId: string
      nodeTitle: string
    }

export function CoursePage() {
  const t = useT()
  const { nodeId } = useParams<{ nodeId: string }>()
  const [searchParams] = useSearchParams()
  // A-UI-2: one-time preselect target from ``?selected=`` — captured at mount so
  // later query/tree changes never yank a node the user has since chosen (an
  // entry intent, not a subscription). Consumed once, then cleared.
  const preselectRef = useRef(searchParams.get('selected'))
  const tree = useCourseStore((s) => s.tree)
  const setTree = useCourseStore((s) => s.setTree)
  const selectedNodeId = useCourseStore((s) => s.selectedNodeId)
  const loading = useCourseStore((s) => s.loading)
  const error = useCourseStore((s) => s.error)

  const [editingLang, setEditingLang] = useState(false)
  const [draftLang, setDraftLang] = useState<string | null>(null)
  const [savingLang, setSavingLang] = useState(false)

  // Generation run-state slot (Task 3.2.5a).
  const [slot, setSlot] = useState<GenerationSlot | null>(null)

  // Д1/В2 — the run card reads the shared work-list store; Д10 — the trigger
  // wakes the shell poll so a fresh run surfaces at once.
  const workItems = useWorkListStore((s) => s.items)
  const requestRefresh = useWorkListStore((s) => s.requestRefresh)

  // Final review/edit modal open-state (Task 3.2.5b). The affordance in
  // NodeDetailPanel lifts the node id + title; the wide SummaryModal consumes
  // both (title for its header — the node name, not the Final's draft title).
  const [summaryNode, setSummaryNode] = useState<{
    id: string
    title: string
  } | null>(null)

  // Refetch the tree so summary badges reflect a just-approved / accepted
  // Final (the badge state lives on the /detail feed).
  const refreshTree = useCallback(async () => {
    if (!tree) return
    const fresh = await nodesApi.getDetail(tree.id)
    setTree(fresh)
  }, [tree, setTree])

  // A saved description may make criteria outdated: the panel asks again.
  const [descriptionRevision, setDescriptionRevision] = useState(0)
  const handleSummaryChanged = useCallback(() => {
    setDescriptionRevision((n) => n + 1)
    void refreshTree()
  }, [refreshTree])

  const runGeneration = useCallback(
    async (nodeId: string, nodeTitle: string, force: boolean) => {
      try {
        const job = await summaryApi.generate(nodeId, force)
        setSlot({ kind: 'run', jobId: job.id, nodeTitle })
        // Д10 — wake the shell poll so this run surfaces within one round-trip,
        // even from the idle cadence; the loop's own read is the one truth (no
        // store seed from the 202, Д10).
        requestRefresh()
      } catch (err) {
        // Unwrap the FastAPI ``{detail: ...}`` envelope, then narrow by the
        // EXACT reason — ``not_yet_generated`` (sibling routes) must NOT land
        // here (Інваріант 4).
        if (err instanceof ApiError && err.status === 422) {
          const detail = uncoveredStaleDetail(err.body)
          if (detail) {
            setSlot({ kind: 'rejection', detail, nodeId, nodeTitle })
            return
          }
        }
        throw err
      }
    },
    [requestRefresh],
  )

  const handleGenerate = useCallback(
    (nodeId: string, nodeTitle: string) => {
      setMethodistRun({ nodeId, nodeTitle, force: false })
    },
    [],
  )

  const [methodistRun, setMethodistRun] = useState<{
    nodeId: string
    nodeTitle: string
    force: boolean
  } | null>(null)
  const [methodistBusy, setMethodistBusy] = useState(false)

  // The run row from the shared store (Д1/В2 fold) — no own poll. Undefined
  // until the woken loop's read lands (one round-trip, Д10); the card then
  // renders. It stays for the store's three-day window, so a finished run keeps
  // showing its outcome until dismissed.
  const runJob =
    slot?.kind === 'run' ? workItems.find((j) => j.id === slot.jobId) : undefined

  const startEditLang = () => {
    setDraftLang(tree?.default_language ?? null)
    setEditingLang(true)
  }

  const saveLang = async () => {
    if (!tree) return
    setSavingLang(true)
    try {
      const updated = await nodesApi.update(tree.id, { default_language: draftLang })
      setTree({ ...tree, default_language: updated.default_language })
      setEditingLang(false)
    } finally {
      setSavingLang(false)
    }
  }

  // Prevent browser from opening dropped files outside the dropzone
  const preventDrop = useCallback((e: DragEvent) => {
    e.preventDefault()
  }, [])

  useEffect(() => {
    if (!nodeId) return
    const { setLoading, setTree, setError } = useCourseStore.getState()
    let cancelled = false

    setLoading(true)
    nodesApi.getDetail(nodeId).then(
      (detail) => {
        if (cancelled) return
        const node = Array.isArray(detail) ? detail[0] : detail
        setTree(node)
        // A-UI-2: open the detail panel for the node we arrived to work on —
        // only if it exists in the loaded tree; a stale/foreign id is ignored
        // silently. Consume-once so subsequent user clicks keep full control.
        const preselect = preselectRef.current
        if (preselect && findNode(node, preselect)) {
          useCourseStore.getState().setSelectedNodeId(preselect)
          preselectRef.current = null
        }
        setLoading(false)
      },
      (err) => {
        if (cancelled) return
        setError(err instanceof Error ? err.message : t('panel.course.loadFailed'))
      },
    )

    return () => {
      cancelled = true
      useCourseStore.getState().reset()
    }
  }, [nodeId, t])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-64px)]">
        <Loader2 size={32} className="animate-spin text-navy" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-[calc(100vh-64px)] px-6">
        <AlertTriangle size={40} className="text-coral mb-4" />
        <p className="text-ink text-lg mb-2">{t('panel.course.errorTitle')}</p>
        <p className="text-ink-muted text-sm mb-4">{error}</p>
        <Link to="/" className="btn-primary">
          <ArrowLeft size={16} />
          {t('panel.course.backToCourses')}
        </Link>
      </div>
    )
  }

  if (!tree) return null

  return (
    <div
      className="h-[calc(100vh-64px)] flex flex-col"
      onDragOver={preventDrop}
      onDrop={preventDrop}
    >
      {/* Top bar */}
      <div className="px-6 py-3 border-b border-canvas-dark/40 bg-white/60 backdrop-blur-sm
                      flex items-center gap-4">
        <Link
          to="/"
          className="p-2 rounded-lg hover:bg-canvas-dark transition-colors"
          title={t('panel.course.backToCourses')}
        >
          <ArrowLeft size={18} className="text-ink-muted" />
        </Link>
        <div className="flex-1 min-w-0">
          <h1 className="font-display text-xl text-ink">{tree.title}</h1>
          {tree.description && (
            <p className="text-ink-muted text-sm">{tree.description}</p>
          )}
        </div>

        {/* O-3: enrolment by the course link */}
        <EnrollmentLinkControl courseId={tree.id} />
        <Link
          to={`/course/${tree.id}/progress`}
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-canvas-dark text-sm text-ink"
        >
          <BarChart3 size={14} className="text-ink-muted" />
          {t('panel.courseProgress.button')}
        </Link>

        {/* Course language — inline view / editor */}
        <div className="flex items-center gap-2 shrink-0">
          {editingLang ? (
            <>
              <LanguageSelect
                value={draftLang}
                onChange={setDraftLang}
                autoLabel={t('panel.course.autoDetect')}
                disabled={savingLang}
                className="min-w-[200px]"
              />
              <button
                className="p-2 rounded-lg hover:bg-forest-pale text-forest"
                onClick={saveLang}
                disabled={savingLang}
                title={t('panel.course.save')}
              >
                {savingLang ? (
                  <Loader2 size={18} className="animate-spin" />
                ) : (
                  <Check size={18} />
                )}
              </button>
              <button
                className="p-2 rounded-lg hover:bg-canvas-dark text-ink-muted"
                onClick={() => setEditingLang(false)}
                disabled={savingLang}
                title={t('panel.course.cancel')}
              >
                <X size={18} />
              </button>
            </>
          ) : (
            <button
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg
                         hover:bg-canvas-dark text-sm"
              onClick={startEditLang}
              title={t('panel.course.changeLanguage')}
            >
              <LanguageBadge code={tree.default_language} />
              <Pencil size={12} className="text-ink-muted" />
            </button>
          )}
        </div>
      </div>

      {/* Canvas + detail panel */}
      <div className="flex-1 flex overflow-hidden">
        <div className="flex-1">
          <CourseCanvas onGenerate={handleGenerate} />
        </div>
        {selectedNodeId && (
          <NodeDetailPanel
            onOpenSummary={(id, title) => setSummaryNode({ id, title })}
            descriptionRevision={descriptionRevision}
          />
        )}
      </div>

      {/* Generation run-state slot (bottom-right, mutually exclusive) */}
      {slot?.kind === 'run' && runJob && (
        <RunStatePanel
          job={runJob}
          nodeTitle={slot.nodeTitle}
          onDismiss={() => setSlot(null)}
        />
      )}
      {slot?.kind === 'rejection' && (
        <RejectionNotice
          staleNodes={slot.detail.uncovered_stale_node_ids.map((id) => ({
            id,
            title: (tree && findNode(tree, id)?.title) || id.slice(0, 8),
          }))}
          nodeTitle={slot.nodeTitle}
          onNavigate={(id) => useCourseStore.getState().setSelectedNodeId(id)}
          onRetryForce={() =>
            setMethodistRun({
              nodeId: slot.nodeId,
              nodeTitle: slot.nodeTitle,
              force: true,
            })
          }
          onDismiss={() => setSlot(null)}
        />
      )}

      {methodistRun && (
        <MethodistRunDialog
          open={Boolean(methodistRun)}
          nodeId={methodistRun.nodeId}
          nodeTitle={methodistRun.nodeTitle}
          force={methodistRun.force}
          busy={methodistBusy}
          onCancel={() => setMethodistRun(null)}
          onConfirm={async () => {
            const { nodeId, nodeTitle, force } = methodistRun
            setMethodistBusy(true)
            try {
              await runGeneration(nodeId, nodeTitle, force)
              setMethodistRun(null)
            } finally {
              setMethodistBusy(false)
            }
          }}
        />
      )}

      {/* Final review/edit modal (Task 3.2.5b c3) */}
      {summaryNode && (
        <SummaryModal
          nodeId={summaryNode.id}
          nodeTitle={summaryNode.title}
          onClose={() => setSummaryNode(null)}
          onChanged={handleSummaryChanged}
        />
      )}
    </div>
  )
}
