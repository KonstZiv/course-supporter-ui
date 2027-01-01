import { useT } from '../../i18n/LanguageContext'
import { verdictWord, type Judged } from '../verdict'

/** The score of an attempt, where there is one, and the word for it. */
export function Score({
  task,
  score,
  passed,
}: {
  task?: Judged
  score: number | null
  passed: boolean
}) {
  const t = useT()
  const { word, spoken } = verdictWord(task, passed)
  const points = score === null ? null : `${score}/100`
  if (!spoken) return [points, t(word)].filter(Boolean).join(' · ')
  return (
    <>
      {points} <span className="sr-only">{t(word)}</span>
    </>
  )
}
