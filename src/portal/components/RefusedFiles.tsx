import { useLanguage } from '../../i18n/LanguageContext'
import { notOpenedPhrase } from '../rejectionReasons'
import type { PortalNotOpened } from '../types'

/** The files a refusal is about, under its words (``said``); a reason of their own is added. */
export function RefusedFiles({ files, said }: { files: PortalNotOpened[]; said: string }) {
  const language = useLanguage()
  if (files.length === 0) return null
  return (
    <ul className="mt-1 space-y-0.5">
      {files.map((file) => {
        const reason = notOpenedPhrase(language, file)
        return (
          <li key={file.path}>
            <span className="break-all font-medium">{file.path}</span>
            {reason !== said && ` — ${reason}`}
          </li>
        )
      })}
    </ul>
  )
}
