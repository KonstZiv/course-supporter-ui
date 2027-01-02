import { useLanguage, useT } from '../../i18n/LanguageContext'
import type { ComposeWindow } from '../../hooks/useComposeWindow'
import { composeLabel } from '../../utils/composePrice'
import { formatNumber } from '../../utils/units'
import { ConfirmDialog } from '../testEditor/ConfirmDialog'

/**
 * The window before composing: the action in its title, the action with the
 * price on its button, and — after a refusal of a lower price — what changed.
 */
export function ComposeDialog({
  opened,
  action,
  busy,
  onCancel,
  onConfirm,
  children,
}: {
  opened: Pick<ComposeWindow<unknown>, 'price' | 'was'>
  action: string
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
      title={action}
      cancelLabel={t('panel.criteria.cancel')}
      confirmLabel={composeLabel(language, action, price)}
      busy={busy}
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      {was !== null && price.kind === 'priced' && (
        <p role="alert" className="text-ink font-medium">
          {t('panel.criteria.compose.priceChanged', {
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
