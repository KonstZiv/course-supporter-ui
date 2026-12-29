import { useEffect, useState } from 'react'
import { useLanguage, useT } from '../../i18n/LanguageContext'
import type { SubmissionPolicyEntry } from '../types'
import { fileProblem, togetherProblem, UnreadableFiles, workOf } from '../work'

/**
 * The files chosen for a task: what is wrong with them, and the file the price
 * is asked for (``work``: null — nothing is chosen; undefined — not known yet, or
 * there is a problem, and the server is not to be asked).
 *
 * ``checked`` false — the one file of a test answered with a file: it is sent as
 * it is, and the server judges it.
 */
export function useWork(policy: SubmissionPolicyEntry | null, checked: boolean) {
  const language = useLanguage()
  const t = useT()
  const [files, setFiles] = useState<File[]>([])
  const [packed, setPacked] = useState<{ of: File[]; archive: File } | null>(null)
  const [unreadable, setUnreadable] = useState<readonly File[]>([])

  const archive = packed?.of === files ? packed.archive : null
  const problemOf = (file: File) => {
    if (!checked) return null
    if (unreadable.includes(file)) return t('portal.files.changed')
    return fileProblem(language, file, files, policy)
  }
  const together = checked ? togetherProblem(language, files, archive, policy) : null
  const unfit = together !== null || files.some((file) => problemOf(file) !== null)

  useEffect(() => {
    if (files.length < 2 || unfit) return
    let active = true
    workOf(files).then(
      (made) => active && setPacked({ of: files, archive: made }),
      (err: unknown) => {
        if (active && err instanceof UnreadableFiles) setUnreadable(err.files)
      },
    )
    return () => {
      active = false
    }
  }, [files, unfit])

  let work: File | null | undefined
  if (files.length === 0) work = null
  else if (!unfit) work = files.length === 1 ? files[0] : (archive ?? undefined)

  return { files, setFiles, problemOf, together, unfit, setUnreadable, work }
}
