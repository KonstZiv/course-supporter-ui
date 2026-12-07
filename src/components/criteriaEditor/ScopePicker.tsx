import { clsx } from 'clsx'
import { useT } from '../../i18n/LanguageContext'
import type { ItemScope } from '../../types/api'
import { SCOPES, SCOPE_KEYS } from './scopeLabels'

export interface ScopePickerProps {
  value?: ItemScope | null
  onChange: (scope: ItemScope) => void
  ariaLabel: string
  disabled?: boolean
  hasError?: boolean
  compact?: boolean
}

/**
 * Segmented radio picker for item completion scope ("place" | "work").
 * When unmarked (null / undefined), neither option is selected.
 */
export function ScopePicker({
  value,
  onChange,
  ariaLabel,
  disabled = false,
  hasError = false,
  compact = false,
}: ScopePickerProps) {
  const t = useT()

  return (
    <div
      className={clsx(
        'inline-flex flex-wrap rounded-lg bg-canvas-dark/60 border',
        compact ? 'p-0.5 gap-0.5' : 'p-1 gap-1',
        hasError ? 'border-coral' : 'border-transparent',
      )}
      role="radiogroup"
      aria-label={ariaLabel}
    >
      {SCOPES.map((sc) => {
        const isSelected = value === sc
        return (
          <button
            key={sc}
            type="button"
            role="radio"
            aria-checked={isSelected}
            disabled={disabled}
            onClick={() => {
              if (!disabled && value !== sc) onChange(sc)
            }}
            className={clsx(
              'rounded-md text-xs font-medium transition-colors',
              compact ? 'px-2.5 py-1' : 'px-3 py-1.5',
              isSelected
                ? 'bg-white text-ink shadow-sm'
                : 'text-ink-muted hover:text-ink',
              disabled && 'opacity-60 cursor-not-allowed',
            )}
          >
            {t(SCOPE_KEYS[sc])}
          </button>
        )
      })}
    </div>
  )
}
