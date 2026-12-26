import { useId, useState, type FormEvent } from 'react'
import { ApiError } from '../../api/client'
import { documentsApi } from '../../api/documents'
import { useT } from '../../i18n/LanguageContext'
import type { MessageKey } from '../../i18n/translate'
import type { AuthoredDocumentSummary } from '../../types/api'
import { documentLabel } from '../../utils/documentLabel'
import { ContactAdmin } from '../ui/ContactAdmin'
import { Modal } from '../ui/Modal'

interface MaterialNameDialogProps {
  material: AuthoredDocumentSummary
  courseTitle: string | null
  sectionTitle: string | null
  onClose: () => void
  /** The name is saved; the window is already closed. */
  onSaved: () => Promise<void>
}

const SAVE_FAILED = 'panel.flow.contextMenu.renameFailed'

function refusalKey(err: unknown): MessageKey {
  if (!(err instanceof ApiError)) return SAVE_FAILED
  if (err.status === 422) return 'panel.flow.detail.nameNotOneLine'
  const detail = (err.body as { detail?: { code?: unknown } } | null)?.detail
  return err.status === 400 && detail?.code === 'SECURITY_REJECTED'
    ? 'panel.flow.detail.nameForbiddenCharacters'
    : SAVE_FAILED
}

/**
 * The author's own name for a material. An empty field gives the name back to
 * the platform; a test written in the system has no summary to be named by, so
 * it always keeps one.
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
  const [name, setName] = useState(material.title ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<MessageKey | null>(null)

  const isTest = material.source_type === 'test_object'
  const title = name.trim() || null
  // Whole sentences, each only where it is true: students do not see a
  // methodological material, and a test's field cannot be left empty.
  const hint = [
    material.material_role !== 'methodological' &&
      t('panel.flow.detail.nameSeenByStudents'),
    !isTest && t('panel.flow.detail.nameLeftEmpty'),
  ]
    .filter(Boolean)
    .join(' ')
  const canSave = !saving && (title !== null || !isTest)

  // Not while a save is on its way: its answer would have nowhere to show.
  function close() {
    if (!saving) onClose()
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!canSave) return
    setError(null)
    setSaving(true)
    try {
      await documentsApi.update(material.id, { title })
    } catch (err) {
      setError(refusalKey(err))
      setSaving(false)
      return
    }
    onClose()
    await onSaved()
  }

  return (
    <Modal open onClose={close} title={t('panel.flow.detail.nameTitle')}>
      <form onSubmit={(event) => void save(event)}>
        <input
          type="text"
          className="input"
          aria-label={t('panel.flow.detail.nameTitle')}
          aria-describedby={error ? `${errorId} ${hintId}` : hintId}
          aria-invalid={error !== null}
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
        {error && (
          <div className="space-y-2 mt-2">
            <p id={errorId} className="text-coral text-sm" role="alert">
              {t(error)}
            </p>
            {error === SAVE_FAILED && (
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
        )}
        <p id={hintId} className="text-sm text-ink-muted mt-2 mb-4">
          {hint}
        </p>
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
