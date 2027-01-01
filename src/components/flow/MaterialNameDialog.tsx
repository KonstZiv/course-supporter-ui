import { useId, useState, type FormEvent } from 'react'
import { ApiError } from '../../api/client'
import { documentsApi } from '../../api/documents'
import { useT } from '../../i18n/LanguageContext'
import { useCourseStore } from '../../stores/course'
import type { MessageKey } from '../../i18n/translate'
import type { AuthoredDocumentSummary, MaterialPurpose } from '../../types/api'
import { documentLabel } from '../../utils/documentLabel'
import {
  asksPurpose,
  isNotCounted,
  purposeKey,
  purposeOptions,
} from '../../utils/materialPurpose'
import { ContactAdmin } from '../ui/ContactAdmin'
import { Modal } from '../ui/Modal'

interface MaterialNameDialogProps {
  material: AuthoredDocumentSummary
  courseTitle: string | null
  sectionTitle: string | null
  onClose: () => void
  /** The changes are saved; the window is already closed. */
  onSaved: () => Promise<void>
}

const NAME_FAILED = 'panel.flow.contextMenu.renameFailed'
const CHANGES_FAILED = 'panel.flow.detail.saveChangesFailed'

/** ``failed`` is what is said when the refusal is not about the name. */
function refusalKey(err: unknown, renamed: boolean, failed: MessageKey): MessageKey {
  // A purpose sent alone leaves the name out of it, whatever the status.
  if (!renamed || !(err instanceof ApiError)) return failed
  if (err.status === 422) return 'panel.flow.detail.nameNotOneLine'
  const detail = (err.body as { detail?: { code?: unknown } } | null)?.detail
  return err.status === 400 && detail?.code === 'SECURITY_REJECTED'
    ? 'panel.flow.detail.nameForbiddenCharacters'
    : failed
}

/**
 * The author's own name for a material, and what it is for. An empty name gives
 * it back to the platform; a test written in the system has no summary to be
 * named by, so it always keeps one. Only what changed is sent.
 *
 * Mounted while open: the field starts from the material it was opened for,
 * and a re-read of the tree does not touch what the author is typing.
 */
export function MaterialNameDialog({
  material,
  courseTitle,
  sectionTitle,
  onClose,
  onSaved,
}: MaterialNameDialogProps) {
  const t = useT()
  const hintId = useId()
  const errorId = useId()
  const purposeId = useId()
  const purposeHintId = useId()
  const [name, setName] = useState(material.title ?? '')
  const stored: string = material.purpose ?? ''
  const [purpose, setPurpose] = useState(stored)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<MessageKey | null>(null)

  const isTest = material.source_type === 'test_object'
  const title = name.trim() || null
  // Whole sentences, each only where it is true: students do not see a
  // methodological material, and a test's field cannot be left empty.
  const hint = [
    material.material_role !== 'methodological' &&
      t('panel.flow.detail.nameSeenByStudents'),
    // A data file is never read: nothing would make its name from the content.
    !isTest &&
      material.source_type !== 'data' &&
      t('panel.flow.detail.nameLeftEmpty'),
  ]
    .filter(Boolean)
    .join(' ')
  const canSave = !saving && (title !== null || !isTest)

  const asks = asksPurpose(material)
  const failedKey = asks ? CHANGES_FAILED : NAME_FAILED
  const offered: string[] = purposeOptions(material)
  // A stored one the kind does not offer stays in sight: the server allows it.
  const options = stored && !offered.includes(stored) ? [...offered, stored] : offered
  // A refusal about the name stands by the field, any other above the buttons.
  const nameRefused = error !== null && error !== CHANGES_FAILED

  // Not while a save is on its way: its answer would have nowhere to show.
  function close() {
    if (!saving) onClose()
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!canSave) return
    const renamed = title !== (material.title?.trim() || null)
    const repurposed = purpose !== stored
    if (!renamed && !repurposed) {
      onClose()
      return
    }
    const changes = {
      ...(renamed && { title }),
      // What differs from the stored one is a code of the list, or none.
      ...(repurposed && { purpose: (purpose || null) as MaterialPurpose | null }),
    }
    setError(null)
    setSaving(true)
    try {
      await documentsApi.update(material.id, changes)
    } catch (err) {
      setError(refusalKey(err, renamed, failedKey))
      setSaving(false)
      return
    }
    // Into the tree at once: should the re-read fail, neither the row nor the
    // next opening of this window shows what was there before.
    useCourseStore.getState().patchDocument(material.id, changes)
    onClose()
    await onSaved()
  }

  const refusal = error && (
    <div className="space-y-2 mt-2">
      <p id={errorId} className="text-coral text-sm" role="alert">
        {t(error)}
      </p>
      {(error === NAME_FAILED || error === CHANGES_FAILED) && (
        <ContactAdmin
          message={t(error)}
          context={{
            course: courseTitle,
            section: sectionTitle,
            material: documentLabel(material),
          }}
          fallback="after-click"
        />
      )}
    </div>
  )

  return (
    <Modal
      open
      onClose={close}
      title={t(
        asks ? 'panel.flow.detail.namePurposeTitle' : 'panel.flow.detail.nameTitle',
      )}
    >
      <form onSubmit={(event) => void save(event)}>
        <input
          type="text"
          className="input"
          aria-label={t('panel.flow.detail.nameTitle')}
          aria-describedby={nameRefused ? `${errorId} ${hintId}` : hintId}
          aria-invalid={nameRefused}
          placeholder={
            isTest ? undefined : documentLabel({ ...material, title: null })
          }
          value={name}
          onChange={(event) => {
            setName(event.target.value)
            setError(null)
          }}
          // Read-only rather than disabled: the field keeps the focus.
          readOnly={saving}
          autoFocus
        />
        {nameRefused && refusal}
        <p id={hintId} className="text-sm text-ink-muted mt-2 mb-4">
          {hint}
        </p>
        {asks && (
          <div className="mb-4">
            <label htmlFor={purposeId} className="block text-sm font-medium text-ink mb-1">
              {t('panel.flow.detail.purposeLabel')}
            </label>
            <select
              id={purposeId}
              className="input"
              aria-describedby={
                error && !nameRefused ? `${errorId} ${purposeHintId}` : purposeHintId
              }
              value={purpose}
              onChange={(event) => {
                setPurpose(event.target.value)
                setError(null)
              }}
              disabled={saving}
            >
              <option value="">{t('panel.flow.detail.purposeNone')}</option>
              {options.map((code) => {
                const key = purposeKey(code, material.task_type)
                return (
                  <option key={code} value={code}>
                    {t(key ?? 'panel.flow.detail.purposeUnknown')}
                  </option>
                )
              })}
            </select>
            <p id={purposeHintId} className="text-sm text-ink-muted mt-2">
              {t('panel.flow.detail.purposeSeen')}
              {isNotCounted(purpose) && ` ${t('panel.flow.detail.purposeNotCounted')}`}
            </p>
            {!nameRefused && refusal}
          </div>
        )}
        {!asks && !nameRefused && refusal}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={close}
            disabled={saving}
          >
            {t('panel.flow.contextMenu.cancel')}
          </button>
          <button type="submit" className="btn-primary btn-sm" disabled={!canSave}>
            {t('panel.flow.contextMenu.renameModal.save')}
          </button>
        </div>
      </form>
    </Modal>
  )
}
