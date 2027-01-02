import { useT } from '../../i18n/LanguageContext'
import { signInAgain } from '../api/portalClient'

/** A quiet reading found the session over: the student signs in again once they are ready to. */
export function SessionOver() {
  const t = useT()
  return (
    <button
      type="button"
      onClick={signInAgain}
      className="w-full rounded-xl bg-coral-pale p-3 text-left text-sm text-coral underline"
    >
      {t('portal.door.status.sessionEnded')}
    </button>
  )
}
