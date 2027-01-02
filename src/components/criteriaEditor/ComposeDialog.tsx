import { useLanguage, useT } from '../../i18n/LanguageContext'
import type { ComposeWindow } from '../../hooks/useComposeWindow'
import type { MessageKey } from '../../i18n/translate'
import { composeLabel } from '../../utils/composePrice'
import { formatNumber } from '../../utils/units'
import { ConfirmDialog } from '../testEditor/ConfirmDialog'

/**
 * The window before a paid action: its title (the action, unless given), the
 * action with the price on its button, and — after a refusal of a lower price —
 * what changed, in the words of composing criteria unless others are given.
 */
export function ComposeDialog({
  opened,
  action,
  title = action,
  priceChanged = 'panel.criteria.compose.priceChanged',
  busy,
  onCancel,
  onConfirm,
  children,
}: {
  opened: Pick<ComposeWindow<unknown>, 'price' | 'was'>
  action: string
  title?: string
  /** Takes `count`, `shown` and `price`. */
  priceChanged?: MessageKey
  busy: boolean
  onCancel: () => void
  onConfirm: () => void
  children: React.ReactNode
}) {
  const language = useLanguage()
  const t = useT()
  const { price, was } = opened

  return (
    <ConfirmDialog
      open
      title={title}
      cancelLabel={t('panel.criteria.cancel')}
      confirmLabel={composeLabel(language, action, price)}
      busy={busy}
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      {was !== null && price.kind === 'priced' && (
        <p role="alert" className="text-ink font-medium">
          {t(priceChanged, {
            count: was,
            shown: formatNumber(language, was),
            price: formatNumber(language, price.units),
          })}
        </p>
      )}
      {children}
    </ConfirmDialog>
  )
}
