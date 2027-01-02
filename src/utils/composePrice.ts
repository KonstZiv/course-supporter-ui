import type { Language } from '../i18n/languages'
import { translate } from '../i18n/translate'
import { formatNumber } from './units'

// The price of a paid action of a model (composing criteria, writing a test's
// explanations), as the server's answer gives it. The number is never counted
// here: what the author sees is what the request carries.

export type ComposePrice =
  /** Charging is off: composing shows no number at all. */
  | { kind: 'free' }
  | { kind: 'priced'; units: number }
  /** Charging is on and there is no price: composing is not offered. */
  | { kind: 'unknown' }

export function composePriceOf(
  chargingEnabled: boolean | undefined,
  units: number | null | undefined,
): ComposePrice {
  if (!chargingEnabled) return { kind: 'free' }
  return typeof units === 'number'
    ? { kind: 'priced', units }
    : { kind: 'unknown' }
}

/** A button's words: the action, with the price cap when there is one. */
export function composeLabel(
  language: Language,
  action: string,
  price: ComposePrice,
): string {
  if (price.kind !== 'priced') return action
  return translate(language, 'panel.criteria.compose.priced', {
    action,
    count: price.units,
    n: formatNumber(language, price.units),
  })
}
