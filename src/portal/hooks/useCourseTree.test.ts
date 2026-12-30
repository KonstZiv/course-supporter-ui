import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { PortalMaterialTreeNode } from '../types'

const courseMaterials = vi.hoisted(() => vi.fn())
vi.mock('../api/portalClient', async (load) => ({
  ...(await load<typeof import('../api/portalClient')>()),
  portalApi: { courseMaterials },
}))

import { rereadCourse, useCourseTree } from './useCourseTree'

const course = (title: string) => ({ id: 'r', title }) as PortalMaterialTreeNode

/** An answer that comes when it is told to. */
function answer() {
  let come!: (title: string) => void
  let fail!: () => void
  const promise = new Promise((resolve, reject) => {
    come = (title) => resolve(course(title))
    fail = () => reject(new Error('gone'))
  })
  courseMaterials.mockReturnValueOnce(promise)
  return { come: (title: string) => act(async () => come(title)), fail: () => act(async () => fail()) }
}

async function shown() {
  courseMaterials.mockResolvedValueOnce(course('at first'))
  const { result } = renderHook(() => useCourseTree('r'))
  await waitFor(() => expect(result.current.tree?.title).toBe('at first'))
  return result
}

beforeEach(() => courseMaterials.mockReset())

// The student sends work and opens the next material before the course is read:
// the reading for the mark of the material must not cost them the other one.
describe('two readings of the course at once', () => {
  it('the quiet one fails: the course after the submission is shown all the same', async () => {
    const result = await shown()
    const [sent, opened] = [answer(), answer()]
    act(() => rereadCourse('r'))
    act(() => rereadCourse('r', true))
    await opened.fail()
    await sent.come('with the work')
    expect(result.current.tree?.title).toBe('with the work')
    expect(result.current.error).toBeNull()
  })

  it('the other one fails: that is said, the quiet one notwithstanding', async () => {
    const result = await shown()
    const [sent, opened] = [answer(), answer()]
    act(() => rereadCourse('r'))
    act(() => rereadCourse('r', true))
    await sent.fail()
    await opened.fail()
    expect(result.current.error).toBe('soft')
  })

  it('two materials opened one after the other: the later answer is the one shown', async () => {
    const result = await shown()
    const [first, second] = [answer(), answer()]
    act(() => rereadCourse('r', true))
    act(() => rereadCourse('r', true))
    await second.come('both opened')
    await first.come('one opened')
    expect(result.current.tree?.title).toBe('both opened')
  })

  it.each(['come', 'fail'] as const)('the quiet one is newer and comes first; the other one then: %s', async (how) => {
    const result = await shown()
    const [sent, opened] = [answer(), answer()]
    act(() => rereadCourse('r'))
    act(() => rereadCourse('r', true))
    await opened.come('with the work, opened')
    await sent[how]('with the work')
    expect(result.current.tree?.title).toBe('with the work, opened')
    expect(result.current.error).toBeNull()
  })

  it('the work is sent after: what the quiet one brings late is out of date', async () => {
    const result = await shown()
    const [opened, sent] = [answer(), answer()]
    act(() => rereadCourse('r', true))
    act(() => rereadCourse('r'))
    await sent.come('with the work')
    await opened.come('without it')
    expect(result.current.tree?.title).toBe('with the work')
  })
})

describe('a quiet reading says when it has brought nothing', () => {
  const missed = vi.fn()
  beforeEach(() => missed.mockReset())

  it.each([
    ['come', 0],
    ['fail', 1],
  ] as const)('%s: %i', async (how, times) => {
    await shown()
    const reading = answer()
    act(() => rereadCourse('r', true, missed))
    await reading[how]('reviewed')
    expect(missed).toHaveBeenCalledTimes(times)
  })

  it('it came after a newer one was asked for', async () => {
    await shown()
    const [quiet, sent] = [answer(), answer()]
    act(() => rereadCourse('r', true, missed))
    act(() => rereadCourse('r'))
    await sent.fail()
    await quiet.come('reviewed')
    expect(missed).toHaveBeenCalledTimes(1)
  })
})

it('another course is opened: what comes of the one before is not shown in it', async () => {
  const [before, now] = [answer(), answer()]
  const { result, rerender } = renderHook(({ id }) => useCourseTree(id), { initialProps: { id: 'r' } })
  rerender({ id: 'other' })
  await before.come('the one before')
  expect(result.current.tree).toBeNull()
  await now.come('the other')
  expect(result.current.tree?.title).toBe('the other')
})
