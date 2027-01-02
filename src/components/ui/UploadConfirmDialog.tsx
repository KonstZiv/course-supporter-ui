import { useEffect, useId, useMemo, useState } from 'react'
import { Modal } from './Modal'
import {
  CODE_ELIGIBLE_TEXT_EXTENSIONS,
  DATA_ELIGIBLE_EXTENSIONS,
  declaredSourceType,
  isVideoUrl,
} from '../../utils/uploadRouting'
import { MAX_DATA_SIZE_BYTES } from '../../utils/uploadValidation'
import { isYamlFileName } from '../../utils/testDraft'
import type {
  AssignmentType,
  MaterialEstimateKind,
  MaterialRole,
  ProcessingEstimateRequest,
} from '../../types/api'
import { formatAudioDuration, taskTypeOptions } from './uploadConfirmMeta'
import { estimateProcessing } from '../../api/billing'
import { useActionPrice, type PriceRequest } from '../../hooks/useActionPrice'
import { readMaterialFeatures } from '../../utils/materialFeatures'
import { isMaterialEstimateKind } from '../../utils/priceEstimate'
import { PriceCard } from '../billing/PriceCard'
import { useLanguage, useT } from '../../i18n/LanguageContext'
import { translateRich } from '../../i18n/translate'

// «Тип документа» — the pre-upload classification dialog (defect #10 +
// task-code-materials R6). Extracted from NodeDetailPanel to components/ui/
// so BOTH upload paths — the side-zone drop area AND the canvas context
// menu — run the same dialog: the role feeds content_kind routing, the task
// type feeds the homework contour, and the code axis (below) is author
// intent that cannot be derived from the extension.
//
// Code axis (R6/defect #9): files whose extension already routes to
// source_type=code (py/zip/…) surface an informational region; html/htm
// files additionally get an explicit «Це код» toggle — an .html lesson has
// two legitimate readings (article → prose extraction vs code example →
// taken verbatim), distinguishable only by the author. The description-only
// note mirrors the backend typicality contract (F2/F7): typical/library
// files and files over 4 MiB enter the material as description only.
//
// Test axis (task 07c): a YAML file with the «Тест» kind becomes a test
// written in the system — the server reads its questions and keeps no file,
// and its role is always educational (it does not read the one sent). Any
// other file or a link with that kind would be refused, so it is not sent.
//
// Data axis (#835): a file a task's program reads. .csv/.geojson/.log are one
// by their name; .json/.txt when the author says so. It is always educational,
// has no task kind and costs nothing, whatever is chosen for the rest.
//
// Price axis (BIL-E): with the node given, the processing of each file is
// priced before the send — one estimate per file, from what the browser reads
// of it (`materialFeatures`). Code and archives are prepared for free first
// (their processing starts after the roles are confirmed) and a YAML test is
// never processed: they have no line. "Not enough" for any file stops the
// whole batch; the purchase opens in a new tab and the price is asked again.

export interface UploadConfirmFile {
  name: string
  sourceType: string
  durationSec?: number | null
  /** The file itself: its features are read for the price. */
  file?: File
}

export interface UploadConfirmProps {
  open: boolean
  /** Keep it stable between renders: a new list is a new batch to price. */
  files: UploadConfirmFile[]
  linkUrl?: string
  /** The node the material goes to; without it no price is asked. */
  nodeId?: string
  onConfirm: (
    role: MaterialRole,
    taskType: AssignmentType | null,
    asCode: boolean,
    asData: boolean,
  ) => void
  onCancel: () => void
}

const extOf = (name: string): string =>
  name.split('.').pop()?.toLowerCase() ?? ''

/** The kind a file is priced as when sent, or null when sending is not paid. */
function paidKind(
  file: UploadConfirmFile,
  asCode: boolean,
  asData: boolean,
): MaterialEstimateKind | null {
  const type =
    declaredSourceType(file.name, asCode, asData) ?? file.sourceType
  return type !== 'code' && isMaterialEstimateKind(type) ? type : null
}

/** The features of each file, read once per batch (null while reading). */
function useFileFeatures(
  files: UploadConfirmFile[],
  active: boolean,
): Map<UploadConfirmFile, ProcessingEstimateRequest> | null {
  const [found, setFound] = useState<{
    files: UploadConfirmFile[]
    features: Map<UploadConfirmFile, ProcessingEstimateRequest>
  } | null>(null)

  useEffect(() => {
    if (!active) return
    let cancelled = false
    void Promise.all(
      files.map(async (f) => {
        // An html file may be sent as code; as text it is read like any text.
        const kind = paidKind(f, false, false)
        const features: ProcessingEstimateRequest =
          kind === null
            ? { kind: 'code' }
            : f.file
              ? await readMaterialFeatures(f.file, kind, f.durationSec ?? null)
              : { kind }
        return [f, features] as const
      }),
    ).then((pairs) => {
      if (!cancelled) setFound({ files, features: new Map(pairs) })
    })
    return () => {
      cancelled = true
    }
  }, [files, active])

  return found && found.files === files ? found.features : null
}

export function UploadConfirmDialog({
  open,
  files,
  linkUrl,
  nodeId,
  onConfirm,
  onCancel,
}: UploadConfirmProps) {
  const language = useLanguage()
  const t = useT()
  const [role, setRole] = useState<MaterialRole | null>(null)
  const [taskType, setTaskType] = useState<AssignmentType | null>(null)
  const [asCode, setAsCode] = useState(false)
  const [asData, setAsData] = useState(false)
  const hintId = useId()

  const pricing = open && nodeId !== undefined
  const features = useFileFeatures(files, pricing && !linkUrl)
  const requests = useMemo((): PriceRequest[] | null => {
    if (!pricing || nodeId === undefined) return []
    if (linkUrl) {
      // What a link holds is not read before it is added: the kind alone.
      const kind = isVideoUrl(linkUrl) ? 'video' : 'web'
      return [{ estimate: () => estimateProcessing(nodeId, { kind }) }]
    }
    const paid = files.filter((f) => paidKind(f, asCode, asData) !== null)
    // Nothing to price: nothing to wait for while the files are read.
    if (paid.length === 0) return []
    if (features === null) return null
    return paid.flatMap((f) => {
      const request = features.get(f)
      if (!request) return []
      return [{ estimate: () => estimateProcessing(nodeId, request) }]
    })
  }, [pricing, nodeId, linkUrl, features, files, asCode, asData])
  const price = useActionPrice(requests)

  const reset = () => {
    setRole(null)
    setTaskType(null)
    setAsCode(false)
    setAsData(false)
  }

  const typeOf = (f: UploadConfirmFile) =>
    declaredSourceType(f.name, asCode, asData) ?? f.sourceType
  const dataFiles = files.filter((f) => typeOf(f) === 'data')
  const others = files.filter((f) => typeOf(f) !== 'data')
  const dataOnly = dataFiles.length > 0 && others.length === 0
  const tooBig = dataFiles.filter(
    (f) => (f.file?.size ?? 0) > MAX_DATA_SIZE_BYTES,
  )

  // The task kind and the role are shown, not stored, where the batch decides
  // them: the author's own pick comes back when the batch reads otherwise.
  const chosenTask = dataOnly ? null : taskType
  const isTest = chosenTask === 'test'
  const yamlOnly =
    !linkUrl && others.length > 0 && others.every((f) => isYamlFileName(f.name))
  const testFromYaml = isTest && yamlOnly
  const testRefused = isTest && !yamlOnly
  const roleFixed = testFromYaml || dataOnly
  const chosenRole: MaterialRole | null = roleFixed ? 'educational' : role
  // Said also when a methodological pick for the rest leaves the data file out.
  const roleNote = testFromYaml
    ? t('panel.upload.dialog.testAlwaysEducational')
    : dataOnly || (dataFiles.length > 0 && role === 'methodological')
      ? t('panel.upload.dialog.dataAlwaysEducational')
      : null

  const refusedBy =
    [testRefused && `${hintId}-refused`, tooBig.length > 0 && `${hintId}-big`]
      .filter(Boolean)
      .join(' ') || undefined
  const canConfirm = chosenRole !== null && !refusedBy && price.ready

  const handleConfirm = () => {
    if (chosenRole && canConfirm) {
      onConfirm(chosenRole, chosenTask, asCode, asData)
      reset()
    }
  }
  const handleCancel = () => {
    reset()
    onCancel()
  }

  const single = files.length === 1 ? files[0]! : null
  const label = linkUrl
    ? linkUrl.slice(0, 50) + (linkUrl.length > 50 ? '…' : '')
    : single
      ? `${single.name}${single.durationSec != null ? ` ${formatAudioDuration(single.durationSec)}` : ''}`
      : t('panel.upload.dialog.filesCount', { count: files.length })

  // Code axis surfaces (files only — a link is never code).
  const routedCode = !linkUrl && files.some((f) => typeOf(f) === 'code')
  const codeEligible =
    !linkUrl &&
    files.some((f) => CODE_ELIGIBLE_TEXT_EXTENSIONS.includes(extOf(f.name)))
  const codeActive = routedCode || asCode
  const dataEligible =
    !linkUrl &&
    files.some((f) => DATA_ELIGIBLE_EXTENSIONS.includes(extOf(f.name)))

  return (
    <Modal open={open} onClose={handleCancel} title={t('panel.upload.dialog.title')}>
      <p className="text-sm text-ink-muted mb-1">
        {translateRich(language, 'panel.upload.dialog.uploading', {
          label: <span className="font-medium text-ink">{label}</span>,
        })}
      </p>
      <p className="text-sm text-ink-muted mb-4">
        {t('panel.upload.dialog.choosePrompt')}
      </p>

      <div className={`flex gap-3 ${roleNote ? 'mb-2' : 'mb-6'}`}>
        <button
          type="button"
          onClick={() => setRole('educational')}
          disabled={roleFixed}
          aria-pressed={chosenRole === 'educational'}
          aria-describedby={roleNote ? `${hintId}-role` : undefined}
          className={`
            flex-1 rounded-xl border-2 p-4 text-center transition-all
            disabled:cursor-not-allowed
            ${chosenRole === 'educational'
              ? 'border-navy bg-navy/5 shadow-sm'
              : 'border-canvas-dark hover:border-navy/40'}
          `}
        >
          <span className="text-2xl block mb-1">📚</span>
          <span className="text-sm font-medium text-ink">{t('panel.upload.role.educationalTitle')}</span>
          <span className="text-[11px] text-ink-muted block mt-0.5">
            {t('panel.upload.role.educationalDesc')}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setRole('methodological')}
          disabled={roleFixed}
          aria-pressed={chosenRole === 'methodological'}
          aria-describedby={roleNote ? `${hintId}-role` : undefined}
          className={`
            flex-1 rounded-xl border-2 p-4 text-center transition-all
            disabled:cursor-not-allowed disabled:opacity-50
            ${chosenRole === 'methodological'
              ? 'border-plum bg-plum/5 shadow-sm'
              : 'border-canvas-dark hover:border-plum/40 disabled:hover:border-canvas-dark'}
          `}
        >
          <span className="text-2xl block mb-1">📋</span>
          <span className="text-sm font-medium text-ink">{t('panel.upload.role.methodologicalTitle')}</span>
          <span className="text-[11px] text-ink-muted block mt-0.5">
            {t('panel.upload.role.methodologicalDesc')}
          </span>
        </button>
      </div>
      {roleNote && (
        <p id={`${hintId}-role`} className="text-xs text-ink-muted mb-6">
          {roleNote}
        </p>
      )}

      {!dataOnly && (
        <div className="mb-4">
          <p className="text-sm text-ink-muted mb-2">
            {t('panel.upload.taskType.prompt')}
          </p>
          <div className="grid grid-cols-4 gap-2">
            <button
              onClick={() => setTaskType(null)}
              className={`
                rounded-lg border p-2 text-xs transition-all
                ${taskType === null
                  ? 'border-navy bg-navy/5 text-ink font-medium'
                  : 'border-canvas-dark text-ink-muted hover:border-navy/40'}
              `}
            >
              {t('panel.upload.taskType.notTask')}
            </button>
            {taskTypeOptions(language).map((opt) => (
              <button
                key={opt.value}
                onClick={() => setTaskType(opt.value)}
                title={opt.hint}
                className={`
                  rounded-lg border p-2 text-xs transition-all
                  ${taskType === opt.value
                    ? 'border-plum bg-plum/5 text-ink font-medium'
                    : 'border-canvas-dark text-ink-muted hover:border-plum/40'}
                `}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {codeEligible && (
        <label className="flex items-start gap-2 mb-3 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={asCode}
            onChange={(e) => setAsCode(e.target.checked)}
            className="mt-0.5"
          />
          <span className="text-sm text-ink">
            {t('panel.upload.code.label')}
            <span className="block text-[11px] text-ink-muted">
              {t('panel.upload.code.desc')}
            </span>
          </span>
        </label>
      )}

      {dataEligible && (
        <label className="flex items-start gap-2 mb-3 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={asData}
            onChange={(e) => setAsData(e.target.checked)}
            className="mt-0.5"
          />
          <span className="text-sm text-ink">
            {t('panel.upload.data.label')}
            <span className="block text-[11px] text-ink-muted">
              {t('panel.upload.data.desc')}
            </span>
          </span>
        </label>
      )}

      {dataFiles.length > 0 && (
        <div className="rounded-lg bg-navy/5 border border-navy/15 p-3 mb-4 text-[12px] text-ink-muted">
          {t('panel.upload.note.dataFile')}
        </div>
      )}
      {tooBig.length > 0 && (
        <div id={`${hintId}-big`} role="alert" className="mb-4 text-[12px] text-coral">
          {tooBig.map((f, i) => (
            <p key={i}>
              {t('panel.upload.validation.dataTooLarge', { name: f.name })}
            </p>
          ))}
        </div>
      )}

      {/* One note at a time: the «Тест» kind decides how the file is read,
          so it replaces the code note. */}
      {testFromYaml ? (
        <div className="rounded-lg bg-navy/5 border border-navy/15 p-3 mb-4 text-[12px] text-ink-muted">
          {t('panel.upload.note.testFromYaml')}
        </div>
      ) : testRefused ? (
        <div
          id={`${hintId}-refused`}
          className="rounded-lg bg-navy/5 border border-navy/15 p-3 mb-4 text-[12px] text-ink-muted"
        >
          {t('panel.upload.note.testRefused')}
        </div>
      ) : (
        codeActive && (
          <div className="rounded-lg bg-navy/5 border border-navy/15 p-3 mb-4 text-[12px] text-ink-muted">
            {t('panel.upload.note.codeActive')}
          </div>
        )
      )}

      {pricing && (
        <div className="mb-4">
          <PriceCard price={price} />
        </div>
      )}

      <div className="flex justify-end gap-2">
        <button className="btn-secondary btn-sm" onClick={handleCancel}>
          {t('panel.upload.dialog.cancel')}
        </button>
        <button
          className="btn-primary btn-sm"
          onClick={handleConfirm}
          disabled={!canConfirm}
          aria-describedby={refusedBy}
        >
          {t('panel.upload.dialog.confirm')}
        </button>
      </div>
    </Modal>
  )
}
