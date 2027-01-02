import { useT } from '../../i18n/LanguageContext'
import type { CourseTreeError } from '../hooks/useCourseTree'
import { Loading } from './Loading'

/** What a page says while the course is being read, or when it could not be (``usePlace``: absent). */
export function CourseTreeStatus({
  loading,
  error,
}: {
  loading: boolean
  error: CourseTreeError | null
}) {
  const t = useT()
  if (error === 'notfound') {
    return (
      <div data-absent className="card p-8 text-ink-muted">
        {t('portal.course.notFound')}
      </div>
    )
  }
  if (error === 'soft') {
    return (
      <div data-absent className="p-3 rounded-xl bg-coral-pale text-coral text-sm max-w-md">
        {t('portal.course.loadFailed')}
      </div>
    )
  }
  return loading && <Loading className="py-12" />
}
