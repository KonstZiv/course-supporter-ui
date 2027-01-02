import { useEffect, useState } from 'react'
import { Mail, CheckCircle2, Clock, AlertCircle, Loader2 } from 'lucide-react'
import { doorRefusal, portalApi, PortalApiError } from '../api/portalClient'
import type { PortalMe } from '../types'
import { useLanguage, useT } from '../../i18n/LanguageContext'
import { useRetry } from '../hooks/useOnRecovery'
import { flowError } from '../recoveryTexts'
import { isEmailShaped } from '../emailShape'
import { RECOVERY_EMAIL_SAVED } from '../signInReturn'

// The server's codes of a refused password (403) → ``recoveryTexts`` key.
const PASSWORD_REFUSALS: Record<string, string> = {
  current_password_required: 'passwordRequired',
  current_password_wrong: 'passwordWrong',
}

const isSessionOver = (err: unknown) =>
  err instanceof PortalApiError && err.status === 401

// A changed address ends every session of the student, this one included. Ask
// the server at once instead of leaving the next click to find out: a 401 makes
// the client lead to the login page, which says why. A server that keeps the
// session answers as usual; any other failure is not about the saved address.
async function sessionEnded(): Promise<boolean> {
  try {
    await portalApi.me(RECOVERY_EMAIL_SAVED)
    return false
  } catch (err) {
    return isSessionOver(err)
  }
}

// Recovery-email management, inline on the portal home (ratify A: a card below
// the courses, its own component). The /me fetch is encapsulated HERE — the home
// page itself keeps its "no /me round-trip" stance; this section is the local
// exception that needs the recovery state. Set/change POSTs the recovery email
// with the current password (the new address is unconfirmed until its mailed
// link is used); "resend" re-POSTs the same address, which needs no password
// (the backend burns the old token and mails a fresh link).
export function RecoveryEmailSection() {
  const language = useLanguage()
  const t = useT()
  const [me, setMe] = useState<PortalMe | null>(null)
  const [loadError, setLoadError] = useState(false)

  const [editing, setEditing] = useState(false)
  const [emailInput, setEmailInput] = useState('')
  const [password, setPassword] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  const [resending, setResending] = useState(false)
  const [resent, setResent] = useState(false)
  const [resendError, setResendError] = useState('')

  const tries = useRetry(loadError)
  useEffect(() => {
    setLoadError(false)
    portalApi
      .me()
      .then(setMe)
      .catch((err) => {
        // 401 is handled inside the client (clear + redirect); anything else is
        // a soft error on this section.
        if (!isSessionOver(err)) setLoadError(true)
      })
  }, [tries])

  const openForm = (prefill: string) => {
    setEmailInput(prefill)
    setPassword('')
    setPasswordError('')
    setFormError('')
    setResent(false)
    setResendError('')
    setEditing(true)
  }

  // Another address than the stored one, the first one too.
  const email = emailInput.trim()
  const changing = email !== me?.recovery_email

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError('')
    setPasswordError('')
    if (!isEmailShaped(email)) {
      setFormError(flowError(language, 'invalidEmail'))
      return
    }
    if (changing && !password) {
      setPasswordError(flowError(language, 'passwordRequired'))
      return
    }
    setSaving(true)
    try {
      const res = await portalApi.setRecoveryEmail(
        changing ? { email, current_password: password } : { email },
      )
      if (changing && (await sessionEnded())) return
      setMe((prev) =>
        prev
          ? {
              ...prev,
              recovery_email: res.recovery_email,
              recovery_email_confirmed: res.recovery_email_confirmed,
            }
          : prev,
      )
      setEditing(false)
    } catch (err) {
      const refusal = PASSWORD_REFUSALS[doorRefusal(err)?.code ?? '']
      if (isSessionOver(err)) {
        // The client is already leading to the login page.
      } else if (refusal) {
        setPasswordError(flowError(language, refusal))
      } else if (err instanceof PortalApiError && err.status === 429) {
        setFormError(flowError(language, 'passwordAttempts'))
      } else if (err instanceof PortalApiError && err.status === 422) {
        setFormError(flowError(language, 'invalidEmail'))
      } else {
        setFormError(flowError(language, 'network'))
      }
    } finally {
      setSaving(false)
    }
  }

  const handleResend = async () => {
    if (!me?.recovery_email) return
    setResending(true)
    setResent(false)
    setResendError('')
    try {
      await portalApi.setRecoveryEmail({ email: me.recovery_email })
      setResent(true)
    } catch (err) {
      // An explicit user action must give feedback (mirror of handleSave). A
      // 401 is handled inside the client (clear + redirect); anything else
      // surfaces a network error while the pending state + affordances stay.
      if (!isSessionOver(err)) setResendError(flowError(language, 'network'))
    } finally {
      setResending(false)
    }
  }

  const card = (children: React.ReactNode) => (
    <section className="mt-12">
      <div className="card p-6 max-w-md">
        <div className="flex items-center gap-2 mb-1">
          <Mail size={18} className="text-navy" />
          <h2 className="font-display text-lg text-ink">{t('portal.recovery.section.title')}</h2>
        </div>
        {children}
      </div>
    </section>
  )

  if (loadError) {
    return card(<p className="text-sm text-coral">{t('portal.recovery.section.loadError')}</p>)
  }

  if (me === null) {
    return card(
      <div className="flex items-center gap-2 text-ink-muted text-sm">
        <Loader2 size={16} className="animate-spin" />
        {t('portal.common.loading')}
      </div>,
    )
  }

  const recoveryEmail = me.recovery_email
  const confirmed = me.recovery_email_confirmed

  if (editing) {
    return card(
      <form onSubmit={handleSave} className="mt-2 space-y-3" noValidate>
        <div>
          <label
            htmlFor="recovery-email"
            className="block text-sm font-medium text-ink mb-1.5"
          >
            {t('portal.recovery.section.emailLabel')}
          </label>
          <input
            id="recovery-email"
            type="email"
            className="input"
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            autoFocus
          />
        </div>
        {changing && (
          <div>
            <label
              htmlFor="recovery-current-password"
              className="block text-sm font-medium text-ink mb-1.5"
            >
              {t('portal.recovery.section.passwordLabel')}
            </label>
            <input
              id="recovery-current-password"
              type="password"
              autoComplete="current-password"
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={passwordError !== '' || undefined}
              aria-describedby={passwordError ? 'recovery-current-password-error' : undefined}
            />
            {passwordError && (
              <p
                id="recovery-current-password-error"
                role="alert"
                className="mt-1.5 text-sm text-coral"
              >
                {passwordError}
              </p>
            )}
          </div>
        )}
        {formError && (
          <div className="flex items-start gap-2 p-2.5 rounded-xl bg-coral-pale text-coral text-sm">
            <AlertCircle size={16} className="shrink-0 mt-0.5" />
            {formError}
          </div>
        )}
        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={saving || !emailInput.trim()}
            className="btn-primary btn-sm"
          >
            {saving ? <Loader2 size={16} className="animate-spin" /> : t('portal.recovery.section.save')}
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="btn-ghost btn-sm"
          >
            {t('portal.recovery.section.cancel')}
          </button>
        </div>
      </form>,
    )
  }

  // --- read states: none / pending / confirmed ---
  if (recoveryEmail === null) {
    return card(
      <>
        <p className="text-sm text-ink-muted mb-4">{t('portal.recovery.section.description')}</p>
        <p className="text-sm text-ink-muted mb-4">{t('portal.recovery.section.stateNone')}</p>
        <button onClick={() => openForm('')} className="btn-primary btn-sm">
          {t('portal.recovery.section.add')}
        </button>
      </>,
    )
  }

  return card(
    <>
      <p className="text-sm text-ink mb-2">{recoveryEmail}</p>
      {confirmed ? (
        <p className="flex items-center gap-1.5 text-sm text-forest mb-4">
          <CheckCircle2 size={16} />
          {t('portal.recovery.section.stateConfirmed')}
        </p>
      ) : (
        <p className="flex items-start gap-1.5 text-sm text-amber-dark mb-4">
          <Clock size={16} className="shrink-0 mt-0.5" />
          {t('portal.recovery.section.statePending')}
        </p>
      )}
      {resent && (
        <p className="flex items-center gap-1.5 text-sm text-forest mb-4">
          <CheckCircle2 size={16} />
          {t('portal.recovery.section.resent')}
        </p>
      )}
      {resendError && (
        <p className="flex items-start gap-1.5 text-sm text-coral mb-4">
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          {resendError}
        </p>
      )}
      <div className="flex items-center gap-2">
        <button
          onClick={() => openForm(recoveryEmail)}
          className="btn-ghost btn-sm"
        >
          {t('portal.recovery.section.change')}
        </button>
        {!confirmed && (
          <button
            onClick={handleResend}
            disabled={resending}
            className="btn-ghost btn-sm"
          >
            {resending ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              t('portal.recovery.section.resend')
            )}
          </button>
        )}
      </div>
    </>,
  )
}
