import { useState } from 'react'
import { Loader2, Download } from 'lucide-react'
import { portalApi, PortalApiError } from '../api/portalClient'
import type { PortalTaskBase } from '../types'
import { useT } from '../../i18n/LanguageContext'

// KD18 P5: the dedicated base-download section for a project task, driven by
// ``item.base``. ready → an active download button (fetches a FRESH presigned
// original on click — one-shot, never cached because it expires — and opens it
// in a new tab); pending / failed → a disabled button + a hint; base === null →
// nothing rendered (a base-less project, submit is still allowed). base === null
// and a non-ready state are DISTINCT states, never collapsed.
export function ProjectBaseSection({
  taskId,
  base,
}: {
  taskId: string
  base: PortalTaskBase
}) {
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState('')
  const t = useT()
  const ready = base.state === 'ready'

  const download = () => {
    if (downloading) return
    setError('')
    setDownloading(true)
    portalApi
      .base(taskId)
      .then((d) => {
        // One-shot presigned URL — never cache it (it expires); open a new tab.
        window.open(d.original_url, '_blank')
      })
      .catch((err) => {
        // The base route's distinct 404 ("No base is available…") vs a generic
        // access 404 ("Task not found.") both arrive as body.detail — show it.
        const body =
          err instanceof PortalApiError
            ? (err.body as { detail?: unknown } | null)
            : null
        setError(
          typeof body?.detail === 'string'
            ? body.detail
            : t('portal.base.loadFailed'),
        )
      })
      .finally(() => setDownloading(false))
  }

  return (
    <section className="space-y-2">
      <h3 className="font-display text-sm text-ink">{t('portal.base.title')}</h3>
      <button
        type="button"
        onClick={download}
        disabled={!ready || downloading}
        className="btn-secondary btn-sm"
      >
        {downloading ? (
          <Loader2 size={16} className="animate-spin" />
        ) : (
          <Download size={16} />
        )}
        {t('portal.base.download')}
      </button>
      {!ready && (
        <p className="text-xs text-ink-muted">
          {base.state === 'pending'
            ? t('portal.base.pending')
            : t('portal.base.failed')}
        </p>
      )}
      {error && <p className="text-xs text-coral">{error}</p>}
    </section>
  )
}
