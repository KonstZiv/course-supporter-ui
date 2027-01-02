import { useId, useState } from 'react'
import { Download, File as FileIcon, Loader2 } from 'lucide-react'
import { portalApi } from '../api/portalClient'
import type { PortalMaterialFile } from '../types'
import { materialError } from '../materialError'
import { useT } from '../../i18n/LanguageContext'
import type { MessageKey } from '../../i18n/translate'

/** How long after the link is followed a press is still the one before it. */
const SAME_PRESS_MS = 1000

/**
 * Follows a link the server signed as a download: the page stays. Not in a new tab,
 * which a browser may refuse to open so long after the press.
 */
function follow(url: string) {
  const link = document.createElement('a')
  link.href = url
  link.download = ''
  link.click()
}

function TaskFile({ file }: { file: PortalMaterialFile }) {
  const t = useT()
  const id = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<MessageKey | null>(null)

  const download = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      // Taken now and not with the page: the link does not live long.
      const { url } = await portalApi.material(file.id)
      if (!url) throw new Error('no link in the answer')
      follow(url)
      setTimeout(() => setBusy(false), SAME_PRESS_MS)
    } catch (err) {
      setBusy(false)
      setError(materialError(err))
    }
  }

  return (
    <li className="rounded-xl border border-canvas-dark px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <FileIcon size={22} className="shrink-0 text-navy" aria-hidden />
        <div className="min-w-0 flex-1 basis-40">
          <p className="text-sm text-ink-muted">{t('portal.lesson.purpose.taskData')}</p>
          <p id={`${id}-name`} className="font-semibold text-ink [overflow-wrap:anywhere]">
            {file.filename ?? file.label}
          </p>
        </div>
        <button
          type="button"
          id={`${id}-get`}
          aria-labelledby={`${id}-get ${id}-name`}
          aria-disabled={busy}
          onClick={() => void download()}
          className="btn-primary max-lg:min-h-11"
        >
          {busy ? (
            <Loader2 size={18} className="animate-spin" aria-hidden />
          ) : (
            <Download size={18} aria-hidden />
          )}
          {t('portal.material.download')}
        </button>
      </div>
      <div aria-live="polite">
        {error !== null && <p className="mt-2 text-sm text-coral">{t(error)}</p>}
      </div>
    </li>
  )
}

/** The data files of a task, for the student's program to read: a line for each. */
export function TaskFiles({ files }: { files: PortalMaterialFile[] }) {
  return (
    <ul className="mt-5 space-y-3">
      {files.map((file) => (
        <TaskFile key={file.id} file={file} />
      ))}
    </ul>
  )
}
