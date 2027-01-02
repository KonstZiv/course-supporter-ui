import type { MessageKey } from '../i18n/translate'
import { PortalApiError } from './api/portalClient'

/** Why a material did not come; null after a 401, which the client answers itself. */
export function materialError(err: unknown): MessageKey | null {
  const status = err instanceof PortalApiError ? err.status : null
  if (status === 401) return null
  return status === 404 ? 'portal.material.unavailable' : 'portal.material.loadFailed'
}
