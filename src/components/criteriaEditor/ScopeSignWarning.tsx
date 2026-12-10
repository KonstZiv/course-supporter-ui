import { AlertTriangle } from 'lucide-react'
import { clsx } from 'clsx'
import { useT } from '../../i18n/LanguageContext'

export interface ScopeSignWarningProps {
  kind: 'criterion' | 'point'
  sign: string
  className?: string
}

/**
 * Non-blocking amber notice shown when "In one place of the work" is selected
 * on an item whose text contains a whole-work sign from the server.
 */
export function ScopeSignWarning({ kind, sign, className }: ScopeSignWarningProps) {
  const t = useT()
  const key =
    kind === 'criterion'
      ? 'panel.criteria.scope.signWarning.criterion'
      : 'panel.criteria.scope.signWarning.point'

  return (
    <div
      role="status"
      className={clsx(
        'flex items-start gap-2 rounded-lg bg-amber-pale border border-amber/30 px-3 py-2 text-xs text-ink leading-relaxed',
        className,
      )}
    >
      <AlertTriangle className="text-amber shrink-0 mt-0.5" size={14} aria-hidden="true" />
      <span>{t(key, { sign })}</span>
    </div>
  )
}
