import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AlertCircle, CheckCircle2, Loader2, Plus, X } from 'lucide-react'
import { documentsApi } from '../api/documents'
import { criteriaApi, criteriaRefusal } from '../api/criteria'
import { ApiError } from '../api/client'
import { useLanguage, useT } from '../i18n/LanguageContext'
import { useCourseStore } from '../stores/course'
import { documentLabel } from '../utils/documentLabel'
import { testEditorPath } from '../utils/testAddress'
import { CriteriaHeader } from '../components/criteriaEditor/CriteriaHeader'
import { PassRule } from '../components/criteriaEditor/PassRule'
import { CriterionView } from '../components/criteriaEditor/CriterionView'
import { ContradictionsBlock } from '../components/criteriaEditor/ContradictionsBlock'
import { CriteriaStatusCard } from '../components/criteriaEditor/CriteriaStatusCard'
import { CriterionForm } from '../components/criteriaEditor/CriterionForm'
import { EditorBar } from '../components/criteriaEditor/EditorBar'
import { useCriteriaEditor } from '../components/criteriaEditor/useCriteriaEditor'
import { ConfirmDialog } from '../components/testEditor/ConfirmDialog'
import { ContactAdmin } from '../components/ui/ContactAdmin'
import { ComposeDialog } from '../components/criteriaEditor/ComposeDialog'
import { ComposeProblemNotice } from '../components/criteriaEditor/ComposeProblemNotice'
import { composeProblemOf, useComposeWindow } from '../hooks/useComposeWindow'
import { CRITERIA_LIMITS } from '../utils/criteriaRules'
import { composePriceOf } from '../utils/composePrice'
import { criteriaState, isComposing } from '../utils/criteriaState'
import { formatNumber } from '../utils/units'
import type { AuthoredDocumentResponse, CriteriaView } from '../types/api'

type PageError =
  | { kind: 'notFound' }
  | { kind: 'notATextTask' }
  | { kind: 'taskNotReady' }
  | { kind: 'noAccess' }
  | { kind: 'tooManyRequests' }
  | { kind: 'failedLoad' }

/** What the compose window was opened for. */
interface Composing {
  kind: 'first' | 'again'
  /** A list is in force, so the server is asked to compose it anew. */
  again: boolean
}

/** Whether a refusal carries the service's code `code`. */
function isCoded(err: ApiError, code: string): boolean {
  const refusal = criteriaRefusal(err.body)
  return refusal?.kind === 'coded' && refusal.code === code
}

interface CriteriaEditorFormProps {
  criteria: CriteriaView
  doc: AuthoredDocumentResponse | null
  documentId: string
  courseTitle: string | null
  onSaved: (updatedView: CriteriaView) => void
  onCancel: () => void
  onAwaitingFirstSubmission: () => void
  onRefreshConcepts: () => void
  onReload: () => void
}

function CriteriaEditorForm({
  criteria,
  doc,
  documentId,
  courseTitle,
  onSaved,
  onCancel,
  onAwaitingFirstSubmission,
  onRefreshConcepts,
  onReload,
}: CriteriaEditorFormProps) {
  const t = useT()
  const [showCancelConfirm, setShowCancelConfirm] = useState(false)

  const {
    items,
    unsaved,
    isValid,
    saving,
    rateLimited,
    serverError,
    serverFieldErrors,
    blocker,
    saveAttempted,
    revealErrors,
    knownCriterionSign,
    knownPointSign,
    updateCriterion,
    addCriterion,
    removeCriterion,
    moveCriterion,
    save,
    clearServerError,
  } = useCriteriaEditor({
    documentId,
    initialCriteria: criteria.in_force?.criteria ?? [],
    layer: criteria.in_force?.layer ?? 'model',
    taskType: doc?.task_type ?? null,
    onSaved,
    onAwaitingFirstSubmission,
    onRefreshConcepts,
  })

  const handleCancelClick = () => {
    if (unsaved) {
      setShowCancelConfirm(true)
    } else {
      onCancel()
    }
  }

  const handleRefreshListClick = () => {
    if (unsaved) {
      setShowCancelConfirm(true)
    } else {
      onReload()
    }
  }

  return (
    <div className="space-y-6">
      {/* Server refusal banner over the form (spec 3.К10) */}
      {serverError && (
        <div className="card p-4 border border-coral bg-coral-pale/40 text-ink space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <AlertCircle size={20} className="text-coral shrink-0 mt-0.5" />
              <div className="space-y-2 min-w-0 flex-1">
                {serverError.kind === 'awaitingFirstSubmission' && (
                  <p className="text-sm">
                    {t('panel.criteria.refusal.awaitingFirstSubmission')}
                  </p>
                )}
                {serverError.kind === 'unknownCriterionId' && (
                  <p className="text-sm">
                    {t('panel.criteria.refusal.unknownCriterionId')}
                  </p>
                )}
                {serverError.kind === 'checkMethodNotAdmitted' && (
                  <p className="text-sm">
                    {t('panel.criteria.refusal.checkMethodNotAdmitted')}
                  </p>
                )}
                {serverError.kind === 'unknownConcept' && (
                  <p className="text-sm">
                    {t('panel.criteria.refusal.unknownConcept')}
                  </p>
                )}
                {serverError.kind === 'mustByAuthorWithoutMust' && (
                  <p className="text-sm">
                    {t('panel.criteria.refusal.mustByAuthorWithoutMust')}
                  </p>
                )}
                {serverError.kind === 'invalidField' && (
                  <p className="text-sm">
                    {t('panel.criteria.refusal.invalidField')}
                  </p>
                )}
                {serverError.kind === 'taskNotReady' && (
                  <p className="text-sm">
                    {t('panel.criteria.refusal.taskNotReady')}
                  </p>
                )}
                {serverError.kind === 'noAccess' && (
                  <p className="text-sm">
                    {t('panel.criteria.refusal.noAccess')}
                  </p>
                )}
                {serverError.kind === 'tooManyRequests' && (
                  <p className="text-sm">
                    {t('panel.criteria.refusal.tooManyRequests')}
                  </p>
                )}
                {serverError.kind === 'failedSave' && (
                  <p className="text-sm">
                    {t('panel.criteria.failed.save')}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {serverError.kind === 'unknownCriterionId' && (
                    <button
                      type="button"
                      onClick={handleRefreshListClick}
                      className="btn-secondary text-xs px-3 py-1.5"
                    >
                      {t('panel.criteria.refreshList')}
                    </button>
                  )}
                  {serverError.kind === 'taskNotReady' && (
                    <button
                      type="button"
                      onClick={onReload}
                      className="btn-secondary text-xs px-3 py-1.5"
                    >
                      {t('panel.criteria.refresh')}
                    </button>
                  )}
                  {serverError.kind === 'failedSave' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void save()}
                        className="btn-secondary text-xs px-3 py-1.5"
                      >
                        {t('panel.criteria.retry')}
                      </button>
                      {serverError.is5xx && (
                        <ContactAdmin
                          fallback="after-click"
                          context={{
                            course: courseTitle,
                            material: doc ? documentLabel(doc) : null,
                          }}
                        />
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={clearServerError}
              aria-label={t('panel.criteria.closeMessage')}
              title={t('panel.criteria.closeMessage')}
              className="text-ink-muted hover:text-ink p-1 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-navy/30 shrink-0"
            >
              <X size={18} />
            </button>
          </div>
        </div>
      )}

      {/* Criteria form cards */}
      <div className="space-y-4">
        {items.map((item, idx) => (
          <CriterionForm
            key={item.id ?? `new-${idx}`}
            criterion={item}
            index={idx}
            totalCount={items.length}
            availableConcepts={criteria.concepts ?? []}
            taskType={doc?.task_type ?? null}
            criterionSign={knownCriterionSign(item)}
            getPointSign={knownPointSign}
            disabled={saving}
            saveAttempted={saveAttempted}
            serverFieldErrors={serverFieldErrors
              .filter((e) => e.index === idx)
              .map((e) => e.field)}
            onChange={(patch) => updateCriterion(idx, patch)}
            onMove={(direction) => moveCriterion(idx, direction)}
            onRemove={() => removeCriterion(idx)}
          />
        ))}
      </div>

      {/* Add criterion button */}
      <div>
        <button
          type="button"
          disabled={saving || items.length >= CRITERIA_LIMITS.maxCriteria}
          onClick={addCriterion}
          title={
            items.length >= CRITERIA_LIMITS.maxCriteria
              ? t('panel.criteria.problem.tooManyCriteria', {
                  max: CRITERIA_LIMITS.maxCriteria,
                })
              : undefined
          }
          className="btn-secondary text-sm px-4 py-2 flex items-center gap-2"
        >
          <Plus size={16} />
          {t('panel.criteria.addCriterion')}
        </button>
      </div>

      {/* Sticky Bottom Action Bar */}
      <EditorBar
        unsaved={unsaved}
        formCriteria={items}
        saving={saving}
        hasErrors={!isValid}
        saveDisabled={rateLimited}
        onSave={() => void save()}
        onRevealErrors={revealErrors}
        onCancel={handleCancelClick}
      />

      {/* Confirm dialog for leaving/canceling with unsaved changes */}
      <ConfirmDialog
        open={blocker.state === 'blocked' || showCancelConfirm}
        title={t('panel.criteria.leaveTitle')}
        cancelLabel={t('panel.criteria.stay')}
        confirmLabel={t('panel.criteria.leave')}
        confirmClass="btn-danger"
        onCancel={() => {
          if (blocker.state === 'blocked') blocker.reset?.()
          setShowCancelConfirm(false)
        }}
        onConfirm={() => {
          if (blocker.state === 'blocked') {
            blocker.proceed?.()
          } else {
            setShowCancelConfirm(false)
            onCancel()
          }
        }}
      >
        <p>{t('panel.criteria.leaveText')}</p>
      </ConfirmDialog>
    </div>
  )
}

/**
 * Keyed by the task: the route keeps one instance when only the id changes, and
 * a window, a refusal or a message of one task must not reach another.
 */
export function CriteriaEditorPage() {
  const { documentId } = useParams<{ documentId: string }>()
  return <CriteriaOfTask key={documentId} />
}

function CriteriaOfTask() {
  const { documentId } = useParams<{ documentId: string }>()
  const language = useLanguage()
  const t = useT()
  const tree = useCourseStore((s) => s.tree)

  const [doc, setDoc] = useState<AuthoredDocumentResponse | null>(null)
  const [criteria, setCriteria] = useState<CriteriaView | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<PageError | null>(null)
  const [showModelList, setShowModelList] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [showScopeWarnings, setShowScopeWarnings] = useState(false)
  const [successBanner, setSuccessBanner] = useState<{
    kind: 'saved' | 'savedWaiting' | 'resetDone'
    works?: number
  } | null>(null)
  const [resetting, setResetting] = useState(false)
  const [showResetConfirm, setShowResetConfirm] = useState(false)
  const [resetError, setResetError] = useState<{
    kind: 'failedReset' | 'tooManyRequests' | 'taskNotReady' | 'noAccess'
    is5xx?: boolean
  } | null>(null)
  const [resetRateLimited, setResetRateLimited] = useState(false)
  const [keeping, setKeeping] = useState(false)
  const keepSent = useRef(false)
  // Moves on whenever the screen gets a newer state than a read on its way can
  // bring, or starts an edit that no answer may change.
  const epoch = useRef(0)

  useEffect(() => {
    if (!resetRateLimited) return
    const timer = setTimeout(() => {
      setResetRateLimited(false)
    }, 60000)
    return () => clearTimeout(timer)
  }, [resetRateLimited])

  const load = useCallback(async () => {
    if (!documentId) return
    epoch.current += 1
    setLoading(true)
    setError(null)
    setShowScopeWarnings(false)

    try {
      const [docSettled, criteriaSettled] = await Promise.allSettled([
        documentsApi.get(documentId),
        criteriaApi.read(documentId),
      ])

      if (docSettled.status === 'fulfilled') {
        setDoc(docSettled.value)
      }

      if (criteriaSettled.status === 'fulfilled') {
        setCriteria(criteriaSettled.value)
      } else {
        const err = criteriaSettled.reason
        if (err instanceof ApiError) {
          if (err.status === 404) {
            setError({ kind: 'notFound' })
          } else if (err.status === 403) {
            setError({ kind: 'noAccess' })
          } else if (err.status === 429) {
            setError({ kind: 'tooManyRequests' })
          } else if (err.status === 422) {
            const refusal = criteriaRefusal(err.body)
            if (refusal?.kind === 'coded') {
              if (refusal.code === 'NOT_A_TEXT_TASK') {
                setError({ kind: 'notATextTask' })
              } else if (refusal.code === 'TASK_NOT_READY') {
                setError({ kind: 'taskNotReady' })
              } else {
                setError({ kind: 'failedLoad' })
              }
            } else {
              setError({ kind: 'failedLoad' })
            }
          } else {
            setError({ kind: 'failedLoad' })
          }
        } else {
          setError({ kind: 'failedLoad' })
        }
      }
    } finally {
      setLoading(false)
    }
  }, [documentId])

  useEffect(() => {
    void load()
  }, [load])

  /** Read the state without the spinner; null when it was not put on screen. */
  const readAgain = useCallback(async () => {
    if (!documentId) return null
    const asked = epoch.current
    try {
      const view = await criteriaApi.read(documentId)
      if (asked !== epoch.current) return null
      setCriteria(view)
      return view
    } catch {
      // The screen keeps what it has; manual refresh remains available.
      return null
    }
  }, [documentId])

  // Read every 10 s while a list is being composed, but never under an edit.
  const polling = !isEditing && criteria !== null && isComposing(criteria)
  useEffect(() => {
    if (!polling) return
    const timer = setInterval(() => void readAgain(), 10000)
    return () => clearInterval(timer)
  }, [polling, readAgain])

  /** Put a newer state on the screen: reads on their way are out of date. */
  const show = useCallback((view: CriteriaView) => {
    epoch.current += 1
    setCriteria(view)
  }, [])

  const refreshConcepts = useCallback(async () => {
    if (!documentId) return
    try {
      const updated = await criteriaApi.read(documentId)
      setCriteria((prev) =>
        prev ? { ...prev, concepts: updated.concepts } : updated,
      )
    } catch {
      // ignore concept refresh failure
    }
  }, [documentId])

  const saidSaved = useCallback((view: CriteriaView) => {
    const waiting = view.waiting_submissions ?? 0
    setSuccessBanner(
      waiting > 0 ? { kind: 'savedWaiting', works: waiting } : { kind: 'saved' },
    )
  }, [])

  const handleSaved = useCallback(
    (updatedView: CriteriaView) => {
      show(updatedView)
      setIsEditing(false)
      setShowScopeWarnings(true)
      setResetError(null)
      saidSaved(updatedView)
    },
    [show, saidSaved],
  )

  const handleReset = useCallback(async () => {
    if (!documentId || resetting || resetRateLimited) return
    setResetting(true)
    setResetError(null)

    try {
      const updatedView = await criteriaApi.reset(documentId)
      setShowResetConfirm(false)
      show(updatedView)
      setIsEditing(false)
      setShowScopeWarnings(false)
      const waiting = updatedView.waiting_submissions ?? 0
      if (waiting > 0) {
        setSuccessBanner({ kind: 'savedWaiting', works: waiting })
      } else {
        setSuccessBanner({ kind: 'resetDone' })
      }
    } catch (err) {
      setShowResetConfirm(false)
      if (err instanceof ApiError) {
        if (err.status === 422) {
          const refusal = criteriaRefusal(err.body)
          if (refusal?.kind === 'coded' && refusal.code === 'TASK_NOT_READY') {
            setResetError({ kind: 'taskNotReady' })
          } else {
            setResetError({ kind: 'failedReset' })
          }
        } else if (err.status === 403) {
          setResetError({ kind: 'noAccess' })
        } else if (err.status === 429) {
          setResetError({ kind: 'tooManyRequests' })
          setResetRateLimited(true)
        } else if (err.status >= 500) {
          setResetError({ kind: 'failedReset', is5xx: true })
        } else {
          setResetError({ kind: 'failedReset' })
        }
      } else {
        setResetError({ kind: 'failedReset' })
      }
    } finally {
      setResetting(false)
    }
  }, [documentId, resetting, resetRateLimited, show])

  const compose = useComposeWindow<Composing>({
    send: async ({ again }, shownPriceUnits) => {
      try {
        show(
          await criteriaApi.compose(documentId!, { again, shownPriceUnits }),
        )
        setShowScopeWarnings(false)
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          setError({ kind: 'notFound' })
        } else if (
          err instanceof ApiError &&
          err.status === 422 &&
          isCoded(err, 'NOT_A_TEXT_TASK')
        ) {
          setError({ kind: 'notATextTask' })
        } else {
          throw err
        }
      }
      return null
    },
    reread: async () => {
      const view = await readAgain()
      return (
        view && {
          price: criteriaState(view).compose
            ? composePriceOf(view.charging_enabled, view.compose_price_units)
            : null,
          composing: isComposing(view),
        }
      )
    },
  })

  const handleKeep = async () => {
    if (!documentId || keepSent.current) return
    keepSent.current = true
    setKeeping(true)
    compose.setProblem(null)
    try {
      const view = await criteriaApi.keep(documentId)
      show(view)
      saidSaved(view)
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.status === 422 &&
        isCoded(err, 'NOTHING_TO_KEEP')
      ) {
        await readAgain()
      } else if (err instanceof ApiError && err.status === 404) {
        setError({ kind: 'notFound' })
      } else {
        compose.setProblem(composeProblemOf(err))
      }
    } finally {
      keepSent.current = false
      setKeeping(false)
    }
  }

  /** Read again by hand: the last refusal goes away with the old state. */
  const refresh = () => {
    compose.setProblem(null)
    void load()
  }

  const backPath = doc?.course_root_id
    ? `/course/${doc.course_root_id}${doc.course_node_id ? `?selected=${doc.course_node_id}` : ''}`
    : '/'

  const docTitle = doc ? documentLabel(doc) : ''
  const isTest = doc?.task_type === 'test'
  const letterContext = {
    course: tree?.title ?? null,
    material: docTitle || null,
  }

  // What both views of a task show above the rest: the result of the last
  // action and the state of the criteria with the next step.
  const stateParts = criteria && (
    <>
      {/* Success banner after save / reset (spec 3.К8, 3.К9) */}
      {successBanner && (
        <div className="card p-4 border border-forest bg-forest-pale/40 text-ink flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={18} className="text-forest shrink-0" />
            <p className="text-sm font-medium">
              {successBanner.kind === 'saved' &&
                t('panel.criteria.saved')}
              {successBanner.kind === 'resetDone' &&
                t('panel.criteria.resetDone')}
              {successBanner.kind === 'savedWaiting' &&
                t('panel.criteria.savedWaiting', {
                  works: successBanner.works ?? 0,
                })}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSuccessBanner(null)}
            aria-label={t('panel.criteria.closeMessage')}
            title={t('panel.criteria.closeMessage')}
            className="text-ink-muted hover:text-ink p-1 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-navy/30 shrink-0"
          >
            <X size={18} />
          </button>
        </div>
      )}

      {compose.problem && (
        <ComposeProblemNotice
          problem={compose.problem}
          context={letterContext}
          onClose={() => compose.setProblem(null)}
          onRefresh={refresh}
        />
      )}

      <CriteriaStatusCard
        criteria={criteria}
        busy={keeping || compose.busy}
        backTo={backPath}
        context={letterContext}
        onCompose={(kind) => {
          setSuccessBanner(null)
          compose.open(
            { kind, again: criteria.status === 'ready' },
            composePriceOf(
              criteria.charging_enabled,
              criteria.compose_price_units,
            ),
          )
        }}
        onKeep={() => void handleKeep()}
        onRefresh={refresh}
      />
    </>
  )

  return (
    <div className="min-h-screen bg-canvas">
      <CriteriaHeader
        title={docTitle}
        taskType={doc?.task_type ?? null}
        courseRootId={doc?.course_root_id ?? null}
        courseNodeId={doc?.course_node_id ?? null}
      />

      <main className="max-w-3xl mx-auto px-6 py-8 space-y-6">
        {loading ? (
          <div className="card p-10 flex flex-col items-center justify-center gap-3 text-center">
            <Loader2 size={32} className="animate-spin text-navy" />
            <p className="text-ink-muted text-sm">{t('panel.criteria.loading')}</p>
          </div>
        ) : error ? (
          /* Full page error card replaces the list. A2 fix: no close message button here. */
          <div className="card p-6 space-y-4">
            <div className="flex items-start gap-3 min-w-0">
              <AlertCircle size={20} className="text-coral shrink-0 mt-0.5" />
              <div className="space-y-3 min-w-0 flex-1">
                {error.kind === 'notFound' && (
                  <p className="text-body text-ink">
                    {t('panel.criteria.refusal.notFound')}
                  </p>
                )}
                {error.kind === 'notATextTask' && (
                  <p className="text-body text-ink">
                    {t('panel.criteria.refusal.notATextTask')}
                  </p>
                )}
                {error.kind === 'taskNotReady' && (
                  <p className="text-body text-ink">
                    {t('panel.criteria.refusal.taskNotReady')}
                  </p>
                )}
                {error.kind === 'noAccess' && (
                  <p className="text-body text-ink">
                    {t('panel.criteria.refusal.noAccess')}
                  </p>
                )}
                {error.kind === 'tooManyRequests' && (
                  <p className="text-body text-ink">
                    {t('panel.criteria.refusal.tooManyRequests')}
                  </p>
                )}
                {error.kind === 'failedLoad' && (
                  <p className="text-body text-ink">
                    {t('panel.criteria.failed.load')}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {(error.kind === 'notFound' || error.kind === 'notATextTask') && (
                    <Link to={backPath} className="btn-secondary text-sm px-4 py-2">
                      {t('panel.criteria.back')}
                    </Link>
                  )}

                  {error.kind === 'notATextTask' && isTest && documentId && (
                    <Link
                      to={testEditorPath(documentId)}
                      className="btn-primary text-sm px-4 py-2"
                    >
                      {t('panel.flow.detail.openTest')}
                    </Link>
                  )}

                  {error.kind === 'taskNotReady' && (
                    <button
                      type="button"
                      onClick={() => void load()}
                      className="btn-secondary text-sm px-4 py-2"
                    >
                      {t('panel.criteria.refresh')}
                    </button>
                  )}

                  {error.kind === 'failedLoad' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void load()}
                        className="btn-secondary text-sm px-4 py-2"
                      >
                        {t('panel.criteria.retry')}
                      </button>
                      <ContactAdmin
                        fallback="after-click"
                        context={{
                          course: tree?.title ?? null,
                          material: docTitle || null,
                        }}
                      />
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : criteria?.status !== 'ready' && criteria ? (
          <div className="space-y-6">
            {stateParts}
            {criteria.contradictions && criteria.contradictions.length > 0 && (
              <ContradictionsBlock contradictions={criteria.contradictions} />
            )}
          </div>
        ) : criteria?.in_force ? (
          isEditing ? (
            <CriteriaEditorForm
              criteria={criteria}
              doc={doc}
              documentId={documentId!}
              courseTitle={tree?.title ?? null}
              onSaved={handleSaved}
              onCancel={() => {
                setIsEditing(false)
                void readAgain()
              }}
              onAwaitingFirstSubmission={() => {
                setIsEditing(false)
                void load()
              }}
              onRefreshConcepts={() => void refreshConcepts()}
              onReload={() => {
                setIsEditing(false)
                void load()
              }}
            />
          ) : (
            <div className="space-y-6">
              {/* Reset refusal banner over the list (spec 3.К10) */}
              {resetError && (
                <div className="card p-4 border border-coral bg-coral-pale/40 text-ink space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <AlertCircle size={20} className="text-coral shrink-0 mt-0.5" />
                      <div className="space-y-2 min-w-0 flex-1">
                        {resetError.kind === 'taskNotReady' && (
                          <p className="text-sm">
                            {t('panel.criteria.refusal.taskNotReady')}
                          </p>
                        )}
                        {resetError.kind === 'noAccess' && (
                          <p className="text-sm">
                            {t('panel.criteria.refusal.noAccess')}
                          </p>
                        )}
                        {resetError.kind === 'tooManyRequests' && (
                          <p className="text-sm">
                            {t('panel.criteria.refusal.tooManyRequests')}
                          </p>
                        )}
                        {resetError.kind === 'failedReset' && (
                          <p className="text-sm">
                            {t('panel.criteria.failed.reset')}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {resetError.kind === 'taskNotReady' && (
                            <button
                              type="button"
                              onClick={() => void load()}
                              className="btn-secondary text-xs px-3 py-1.5"
                            >
                              {t('panel.criteria.refresh')}
                            </button>
                          )}
                          {resetError.kind === 'failedReset' && (
                            <>
                              <button
                                type="button"
                                disabled={resetting || resetRateLimited}
                                onClick={() => void handleReset()}
                                className="btn-secondary text-xs px-3 py-1.5"
                              >
                                {t('panel.criteria.retry')}
                              </button>
                              {resetError.is5xx && (
                                <ContactAdmin
                                  fallback="after-click"
                                  context={{
                                    course: tree?.title ?? null,
                                    material: docTitle || null,
                                  }}
                                />
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setResetError(null)}
                      aria-label={t('panel.criteria.closeMessage')}
                      title={t('panel.criteria.closeMessage')}
                      className="text-ink-muted hover:text-ink p-1 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-navy/30 shrink-0"
                    >
                      <X size={18} />
                    </button>
                  </div>
                </div>
              )}

              {stateParts}

              {/* Layer label, count and Edit / Reset buttons above the list (spec 3.К3, 3.К4) */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span
                    title={
                      criteria.in_force.layer === 'model'
                        ? t('panel.criteria.layer.modelHint')
                        : t('panel.criteria.layer.authorHint')
                    }
                    className="font-display text-xl text-ink font-semibold"
                  >
                    {criteria.in_force.layer === 'model'
                      ? t('panel.criteria.layer.model')
                      : t('panel.criteria.layer.author')}
                  </span>
                  <span className="text-sm text-ink-muted">
                    ({t('panel.criteria.count', {
                      count: criteria.in_force.criteria.length,
                    })})
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  {criteria.in_force.layer === 'author' && (
                    <button
                      type="button"
                      disabled={resetting || resetRateLimited}
                      onClick={() => setShowResetConfirm(true)}
                      className="btn-secondary text-sm px-4 py-2"
                    >
                      {t('panel.criteria.reset')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      // A read on its way must not change what is edited.
                      epoch.current += 1
                      setSuccessBanner(null)
                      setResetError(null)
                      compose.setProblem(null)
                      setShowScopeWarnings(false)
                      setIsEditing(true)
                    }}
                    className="btn-primary text-sm px-4 py-2"
                  >
                    {t('panel.criteria.edit')}
                  </button>
                </div>
              </div>

              <PassRule inForce={criteria.in_force} />

              <div className="space-y-4">
                {criteria.in_force.criteria.map((c) => (
                  <CriterionView
                    key={c.id}
                    criterion={c}
                    layer={criteria.in_force!.layer}
                    showScopeWarnings={showScopeWarnings}
                  />
                ))}
              </div>

              {criteria.in_force.layer === 'author' &&
                criteria.model &&
                criteria.model.length > 0 && (
                  <div className="space-y-4 pt-4 border-t border-canvas-dark/60">
                    <button
                      type="button"
                      onClick={() => setShowModelList((prev) => !prev)}
                      className="btn-secondary text-sm px-4 py-2"
                    >
                      {showModelList
                        ? t('panel.criteria.hideModel')
                        : t('panel.criteria.showModel')}
                    </button>

                    {showModelList && (
                      <div className="space-y-4 pt-2">
                        <h3 className="font-display text-lg text-ink font-semibold">
                          {t('panel.criteria.modelHeading')}
                        </h3>
                        <div className="space-y-4">
                          {criteria.model.map((c) => (
                            <CriterionView
                              key={c.id}
                              criterion={c}
                              layer={null}
                              showPassMark={false}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

              {criteria.contradictions && criteria.contradictions.length > 0 && (
                <ContradictionsBlock
                  contradictions={criteria.contradictions}
                />
              )}

              {/* Confirm dialog for resetting to system list (spec 3.К9) */}
              <ConfirmDialog
                open={showResetConfirm}
                title={t('panel.criteria.resetTitle')}
                cancelLabel={t('panel.criteria.cancel')}
                confirmLabel={t('panel.criteria.resetConfirm')}
                confirmClass="btn-danger"
                busy={resetting}
                onCancel={() => {
                  if (!resetting) setShowResetConfirm(false)
                }}
                onConfirm={() => void handleReset()}
              >
                <p>{t('panel.criteria.resetText')}</p>
              </ConfirmDialog>
            </div>
          )
        ) : null}

        {/* Outside the two views, so a state that changes keeps the window. */}
        {compose.opened && criteria && (
          <ComposeDialog
            opened={compose.opened}
            action={
              compose.opened.action.kind === 'again'
                ? t('panel.criteria.compose.again')
                : t('panel.criteria.compose.button')
            }
            busy={compose.busy}
            onCancel={compose.close}
            onConfirm={() => void compose.confirm()}
          >
            <p>
              {compose.opened.price.kind === 'priced' &&
                `${t('panel.criteria.compose.cost', {
                  n: formatNumber(language, compose.opened.price.units),
                })} `}
              {t('panel.criteria.compose.reviewAfter')}
            </p>
            {criteria.in_force && (criteria.reviewed_submissions ?? 0) > 0 && (
              <p>
                {t('panel.criteria.compose.reviewed', {
                  n: formatNumber(language, criteria.reviewed_submissions ?? 0),
                })}
              </p>
            )}
            {criteria.in_force?.layer === 'author' && (
              <p>{t('panel.criteria.compose.authorEdit')}</p>
            )}
          </ComposeDialog>
        )}
      </main>
    </div>
  )
}
