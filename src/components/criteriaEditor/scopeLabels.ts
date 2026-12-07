import type { MessageKey } from '../../i18n/translate'
import type { ItemScope } from '../../types/api'

export const SCOPES: readonly ItemScope[] = ['place', 'work']

export const SCOPE_KEYS: Record<ItemScope, MessageKey> = {
  place: 'panel.criteria.scope.place',
  work: 'panel.criteria.scope.work',
}

export function scopeMessageKey(scope: ItemScope | null | undefined): MessageKey {
  return scope === 'place' || scope === 'work'
    ? SCOPE_KEYS[scope]
    : 'panel.criteria.scope.none'
}
