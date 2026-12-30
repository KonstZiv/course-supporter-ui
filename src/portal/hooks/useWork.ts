import { useEffect, useState } from 'react'
import { useLanguage, useT } from '../../i18n/LanguageContext'
import type { SubmissionPolicyEntry } from '../types'
import { fileProblem, isArchive, togetherProblem, UnreadableFiles, workOf } from '../work'

/**
 * The files chosen for a task: what is wrong with them, and the file the price
 * is asked for (``work``: null — nothing is chosen; undefined — not known yet, or
 * there is a problem, and the server is not to be asked).
 *
 * ``single`` — a project, one archive. ``checked`` false — the one file of a test
 * answered with a file: it is sent as it is, and the server judges it.
 */
export function useWork(policy: SubmissionPolicyEntry | null, single: boolean, checked: boolean) {
  const language = useLanguage()
  const t = useT()
  const [files, setFiles] = useState<File[]>([])
  const [packed, setPacked] = useState<{ of: File[]; archive: File } | null>(null)
  const [unreadable, setUnreadable] = useState<readonly File[]>([])

  const archive = packed?.of === files ? packed.archive : null
  const problemOf = (file: File) => {
    if (!checked) return null
    if (unreadable.includes(file)) return t('portal.files.changed')
    const problem = fileProblem(language, file, single ? [file] : files, policy)
    // Of several it is said once, of all of them.
    const loose = single && files.length === 1 && !isArchive(file)
    return problem ?? (loose ? t('portal.files.oneArchive') : null)
  }
  let together = checked ? togetherProblem(language, files, archive, policy) : null
  if (single && files.length > 1) together = t('portal.files.oneArchive')
  const unfit = together !== null || files.some((file) => problemOf(file) !== null)

  useEffect(() => {
    if (files.length < 2 || unfit) return
    let active = true
    workOf(files).then(
      (made) => active && setPacked({ of: files, archive: made }),
      // Not packed for a reason of another kind: to choose them again is the way on.
      (err: unknown) =>
        active && setUnreadable(err instanceof UnreadableFiles ? err.files : files),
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
