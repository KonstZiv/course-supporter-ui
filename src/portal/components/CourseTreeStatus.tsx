import { Loader2 } from 'lucide-react'
import { useT } from '../../i18n/LanguageContext'
import type { CourseTreeError } from '../hooks/useCourseTree'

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
  if (!loading) return null
  return (
    <div data-absent className="flex items-center gap-2 text-ink-muted py-12">
      <Loader2 size={18} className="animate-spin" />
      {t('portal.common.loading')}
    </div>
  )
}
