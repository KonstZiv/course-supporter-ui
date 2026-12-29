import { useId } from 'react'
import { Link } from 'react-router-dom'
import { useT } from '../../i18n/LanguageContext'
import {
  ChevronDown,
  ChevronRight,
  Video,
  Music,
  Image,
  FileText,
  FileCode,
  Globe,
  type LucideIcon,
} from 'lucide-react'
import type { PortalMaterialItem, PortalMaterialTreeNode, PortalSourceType } from '../types'
import { useSwitched } from '../hooks/usePlace'
import { hasMaterials, lessonOf } from '../lessons'
import { SubmissionBadge } from './SubmissionBadge'

const ICON_BY_SOURCE: Record<PortalSourceType, LucideIcon> = {
  video: Video,
  audio: Music,
  presentation: Image,
  text: FileText,
  web: Globe,
  code: FileCode,
}

function iconFor(sourceType: string): LucideIcon {
  // Total over the wire ``str`` — an unexpected source_type falls to FileText.
  return ICON_BY_SOURCE[sourceType as PortalSourceType] ?? FileText
}

/** Where a lesson opens, or one step of it. */
type AddressOf = (lessonId: string, materialId?: string) => string

function DocumentRow({ item, to }: { item: PortalMaterialItem; to: string }) {
  const Icon = iconFor(item.source_type)
  return (
    <Link
      to={to}
      className="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3 py-2 rounded-lg
                 hover:bg-canvas-dark/50 transition-colors"
    >
      <Icon size={16} className="text-ink-muted shrink-0" aria-hidden />
      <span className="flex-1 min-w-[60%] break-words text-ink">{item.label}</span>
      {item.kind === 'task' && item.overlay && (
        <SubmissionBadge overlay={item.overlay} />
      )}
    </Link>
  )
}

/** The materials of a section: its own, then its nested sections, open and foldable. */
function SectionContent({
  section,
  lessonId,
  addressOf,
}: {
  section: PortalMaterialTreeNode
  lessonId: string
  addressOf: AddressOf
}) {
  return (
    <div className="pl-4 border-l border-canvas-dark/40 ml-3">
      {section.documents.map((doc) => (
        <DocumentRow key={doc.id} item={doc} to={addressOf(lessonId, doc.id)} />
      ))}
      {section.children.map((child) => (
        <NestedSection key={child.id} section={child} lessonId={lessonId} addressOf={addressOf} />
      ))}
    </div>
  )
}

function NestedSection(props: {
  section: PortalMaterialTreeNode
  lessonId: string
  addressOf: AddressOf
}) {
  const { section } = props
  const [folded, toggle] = useSwitched(section.id)
  const expanded = !folded
  const hasContent = section.children.length > 0 || section.documents.length > 0
  const Chevron = expanded ? ChevronDown : ChevronRight
  return (
    <div>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={hasContent ? expanded : undefined}
        className="w-full flex items-center gap-2 px-2 py-2 rounded-lg text-left
                   font-medium text-ink hover:bg-canvas-dark/40 transition-colors"
      >
        {hasContent ? (
          <Chevron size={16} className="text-ink-muted shrink-0" aria-hidden />
        ) : (
          <span className="w-4 shrink-0" />
        )}
        <span className="min-w-0 break-words">{section.title}</span>
      </button>
      {expanded && <SectionContent {...props} />}
    </div>
  )
}

/**
 * A lesson of the course: its name leads to its page; the number of its steps
 * unfolds the materials, each a link to its own step. An unfolded lesson is
 * unfolded still when the student comes back, while the tab is open.
 */
function LessonRow({ section, addressOf }: { section: PortalMaterialTreeNode; addressOf: AddressOf }) {
  const [expanded, toggle] = useSwitched(section.id)
  const t = useT()
  const id = useId()
  const Chevron = expanded ? ChevronDown : ChevronRight

  if (!hasMaterials(section)) {
    return (
      <div className="px-3 py-3">
        <p className="break-words font-semibold text-ink">{section.title}</p>
        <p className="text-sm text-ink-muted">{t('portal.lesson.empty')}</p>
      </div>
    )
  }
  return (
    <div className="py-1.5">
      <div className="flex flex-wrap items-start gap-x-3 px-3">
        <Link
          id={`${id}-name`}
          to={addressOf(section.id)}
          className="min-w-0 basis-full break-words py-1 font-semibold text-navy hover:underline sm:flex-1"
        >
          {section.title}
        </Link>
        {/* Its name for a screen reader: the lesson, then what is written on it. */}
        <button
          type="button"
          id={`${id}-steps`}
          aria-labelledby={`${id}-name ${id}-steps`}
          aria-expanded={expanded}
          onClick={toggle}
          className="btn-ghost btn-sm shrink-0 whitespace-nowrap max-lg:min-h-11"
        >
          {t('portal.lesson.steps', { count: lessonOf(section).steps.length })}
          <Chevron size={16} aria-hidden />
        </button>
      </div>
      {expanded && (
        <SectionContent section={section} lessonId={section.id} addressOf={addressOf} />
      )}
    </div>
  )
}

// The course page's list (Phase 6 / T4b, c2; the lesson page, Г-92): the
// materials outside the sections, then the lessons. The whole subtree arrives
// in one call (probe B), so unfolding is purely client-side — no per-node fetch
// (ratify Q3). A material opens on the lesson page and nowhere else.
export function PortalMaterialTree({
  root,
  addressOf,
}: {
  root: PortalMaterialTreeNode
  addressOf: AddressOf
}) {
  const t = useT()
  const empty = root.documents.length === 0 && root.children.length === 0
  if (empty) {
    return <p className="text-ink-muted px-2 py-4">{t('portal.tree.empty')}</p>
  }
  return (
    <div>
      {root.documents.map((doc) => (
        <DocumentRow key={doc.id} item={doc} to={addressOf(root.id, doc.id)} />
      ))}
      <div className="divide-y divide-canvas-dark">
        {root.children.map((child) => (
          <LessonRow key={child.id} section={child} addressOf={addressOf} />
        ))}
      </div>
    </div>
  )
}
