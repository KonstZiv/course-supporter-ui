import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { clsx } from 'clsx'
import { useT } from '../../i18n/LanguageContext'
import type { MessageKey } from '../../i18n/translate'

/** How long a spinner turns before the page says that it is the server who is slow, in milliseconds. */
const SLOW = 10_000

/** Something is being loaded, and the page is not whole yet (``usePlace``: absent). */
export function Loading({
  className = 'text-sm',
  words = 'portal.common.loading',
}: {
  className?: string
  words?: MessageKey
}) {
  const t = useT()
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), SLOW)
    return () => window.clearTimeout(timer)
  }, [])
  return (
    <div data-absent className={clsx('text-ink-muted', className)}>
      <p className="flex items-center gap-2">
        <Loader2 size={18} className="shrink-0 animate-spin" />
        {t(words)}
      </p>
      <p role="status" className="mt-2 empty:hidden">
        {slow && t('portal.common.slow')}
      </p>
    </div>
  )
}
