import { useParams } from 'react-router-dom'
import { CourseTreeStatus } from '../components/CourseTreeStatus'
import { PortalHeader } from '../components/PortalHeader'
import { PortalMaterialTree } from '../components/PortalMaterialTree'
import { useCourseTree } from '../hooks/useCourseTree'
import { usePlace } from '../hooks/usePlace'
import { lessonAddress } from '../lessons'

/** A course: its lessons, each a link to the page that opens its materials. */
export function PortalCoursePage() {
  const { tenantId = '', rootId = '' } = useParams()
  const { tree, error } = useCourseTree(rootId)
  usePlace()

  return (
    <div className="flex-1">
      <PortalHeader current="courses" />

      <main className="max-w-4xl mx-auto px-6 py-10">
        {tree && <h1 className="page-title mb-6 break-words">{tree.title}</h1>}
        <CourseTreeStatus loading={tree === null} error={error} />
        {tree && (
          <div className="card p-4">
            <PortalMaterialTree
              root={tree}
              addressOf={(lessonId, materialId) =>
                lessonAddress(tenantId, rootId, lessonId, materialId)
              }
            />
          </div>
        )}
      </main>
    </div>
  )
}
