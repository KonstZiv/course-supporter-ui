import { courseAddress } from './openCourses'
import { kindOf } from './purpose'
import type { PortalMaterialItem, PortalMaterialTreeNode } from './types'

// A course the way its student goes through it: lessons, and in each one its
// numbered steps. A lesson is a section of the first level; its steps are the
// section's materials and then those of the sections nested in it, depth
// first — the order the tree itself has.

export interface Step {
  item: PortalMaterialItem
  number: number
}

/** The steps of one section: the lesson's own (no title) or a nested one's. */
export interface StepGroup {
  id: string
  title: string | null
  steps: Step[]
}

export interface Lesson {
  id: string
  title: string
  steps: Step[]
  groups: StepGroup[]
}

export function hasMaterials(node: PortalMaterialTreeNode): boolean {
  return node.documents.length > 0 || node.children.some(hasMaterials)
}

function hasAttempts(node: PortalMaterialTreeNode): boolean {
  return (
    node.documents.some((item) => item.overlay !== null && item.overlay.presentation !== null) ||
    node.children.some(hasAttempts)
  )
}

/** The lesson of a section. Nested sections without a material are left out. */
export function lessonOf(section: PortalMaterialTreeNode): Lesson {
  const steps: Step[] = []
  const groups: StepGroup[] = []
  const visit = (node: PortalMaterialTreeNode, title: string | null) => {
    const own = node.documents.map((item, i) => ({ item, number: steps.length + i + 1 }))
    steps.push(...own)
    groups.push({ id: node.id, title, steps: own })
    for (const child of node.children.filter(hasMaterials)) visit(child, child.title)
  }
  visit(section, null)
  return { id: section.id, title: section.title, steps, groups }
}

/**
 * The lesson of an address. The course's own id names the materials that lie
 * outside its sections; null — there is no such lesson.
 */
export function findLesson(course: PortalMaterialTreeNode, id: string): Lesson | null {
  if (id === course.id) {
    return course.documents.length > 0 ? lessonOf({ ...course, children: [] }) : null
  }
  const section = course.children.find((child) => child.id === id)
  return section === undefined ? null : lessonOf(section)
}

/** A step of a course, with the lesson and the tree it was found in. */
export interface OpenStep {
  course: PortalMaterialTreeNode
  lesson: Lesson
  step: Step
}

/** The step of an address, or null when the course has none there. */
export function findStep(
  course: PortalMaterialTreeNode,
  lessonId: string,
  materialId: string | undefined,
): OpenStep | null {
  const lesson = findLesson(course, lessonId)
  const step = lesson?.steps.find(({ item }) => item.id === materialId)
  return lesson && step ? { course, lesson, step } : null
}

/**
 * The step of a material wherever in the course it is: its author may have moved
 * it to another lesson since the address was kept.
 */
export function findMoved(course: PortalMaterialTreeNode, materialId: string): OpenStep | null {
  for (const { id } of [course, ...course.children]) {
    const found = findStep(course, id, materialId)
    if (found !== null) return found
  }
  return null
}

/** The lesson with materials that comes after `id`; after the course's own materials, the first. */
export function lessonAfter(course: PortalMaterialTreeNode, id: string): Lesson | null {
  const from = course.children.findIndex((child) => child.id === id) + 1
  const section = course.children.slice(from).find(hasMaterials)
  return section === undefined ? null : lessonOf(section)
}

/**
 * Whether a step explains how to go through a lesson: the first step of the
 * first lesson, while the student has sent nothing in the course, and only
 * where the lesson has everything the hint names.
 */
export function explainsSteps(course: PortalMaterialTreeNode, lesson: Lesson, step: Step): boolean {
  const kinds = lesson.steps.map(({ item }) => kindOf(item))
  return (
    step.number === 1 &&
    course.children.find(hasMaterials)?.id === lesson.id &&
    !hasAttempts(course) &&
    kinds.includes('video') &&
    kinds.includes('test') &&
    kinds.includes('homework')
  )
}

/**
 * Where a lesson opens, or one step of it. A step is named by its material and
 * not by its number: the number changes when the author moves materials.
 */
export function lessonAddress(
  tenantId: string,
  courseId: string,
  lessonId: string,
  materialId?: string,
): string {
  const lesson = `${courseAddress(tenantId, courseId)}/lessons/${lessonId}`
  return materialId === undefined ? lesson : `${lesson}/${materialId}`
}
