// Sign-in that brings the student back to the address they were opening: a
// protected page without a session, an expired session (any bearer call
// answered 401), or a return from the payment page. The address travels in
// the sign-in page's own address, as `next` — it survives a full page load
// and keeps nothing in the browser.

const NEXT_PARAM = 'next'
const NOTICE_PARAM = 'notice'

/**
 * Why the student has to sign in again, when it was their own doing. The
 * sign-in page says it in its own words, so the address carries a code only.
 */
export const RECOVERY_EMAIL_SAVED = 'recovery-email-saved'
export type SignInNotice = typeof RECOVERY_EMAIL_SAVED

/**
 * The tenant's sign-in page; with `next` (a path and its query), the way back;
 * with `notice`, why the sign-in is asked for.
 */
export function loginAddress(
  tenantId: string,
  next?: string | null,
  notice?: SignInNotice | null,
): string {
  const query = [
    next ? `${NEXT_PARAM}=${encodeURIComponent(next)}` : '',
    notice ? `${NOTICE_PARAM}=${notice}` : '',
  ].filter(Boolean)
  return [`/${tenantId}/login`, query.join('&')].filter(Boolean).join('?')
}

/** The `next` of a sign-in page's query, or null. */
export function nextOf(search: URLSearchParams): string | null {
  return search.get(NEXT_PARAM)
}

/** The notice of a sign-in page's query, or null for none or an unknown one. */
export function noticeOf(search: URLSearchParams): SignInNotice | null {
  return search.get(NOTICE_PARAM) === RECOVERY_EMAIL_SAVED ? RECOVERY_EMAIL_SAVED : null
}

/** The same query without its notice. */
export function withoutNotice(search: URLSearchParams): URLSearchParams {
  const rest = new URLSearchParams(search)
  rest.delete(NOTICE_PARAM)
  return rest
}

/**
 * Where sign-in leads: `next` when it is a path inside this very tenant's
 * portal — it starts with "/<tenant>/" and holds no "//" (nor a backslash,
 * which a browser reads as one) — else the tenant's home. Another tenant's
 * path, another site, or no `next` at all lead home.
 */
export function afterSignIn(tenantId: string, next: string | null): string {
  if (
    next !== null &&
    next.startsWith(`/${tenantId}/`) &&
    !next.includes('//') &&
    !next.includes('\\')
  ) {
    return next
  }
  return `/${tenantId}/home`
}
