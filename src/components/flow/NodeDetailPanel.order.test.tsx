import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NodeDetailPanel } from './NodeDetailPanel'
import { api, ApiError } from '../../api/client'
import { nodesApi } from '../../api/nodes'
import { useCourseStore } from '../../stores/course'
import type { AuthoredDocumentSummary, NodeWithDocuments } from '../../types/api'

vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => vi.fn(),
}))

const BUSY =
  'Порядок поки не змінено: матеріал цього розділу саме зберігається після обробки. Спробуйте, будь ласка, ще раз за хвилину.'
const failed = (name: string) =>
  `Не вдалося перемістити «${name}». Спробуйте, будь ласка, ще раз.`
const up = (name: string) => `Перемістити «${name}» вище`
const down = (name: string) => `Перемістити «${name}» нижче`

function material(
  id: string,
  title: string,
  extra: Partial<AuthoredDocumentSummary> = {},
): AuthoredDocumentSummary {
  return {
    id,
    course_node_id: 'node-1',
    source_type: 'presentation',
    material_role: 'educational',
    task_type: null,
    order: 0,
    filename: null,
    title,
    source_url: 's3://bucket/file',
    language: 'ukr',
    state: 'ready',
    processing_phase: 'ready',
    content_fingerprint: null,
    error_message: null,
    error_category: null,
    created_at: '',
    ...extra,
  }
}

// The kinds ahead of the lecture are the ones a place must not skip.
const PLAN = material('plan', 'План', { material_role: 'methodological' })
const TEST = material('test', 'Тест', {
  source_type: 'test_object',
  task_type: 'test',
})
const LECTURE = material('lecture', 'Лекція')
const VIDEO = material('video', 'Відео', {
  source_type: 'video',
  state: 'error',
  processing_phase: 'error',
})
const ALL = [PLAN, TEST, LECTURE, VIDEO]

function nodeWith(docs: AuthoredDocumentSummary[]): NodeWithDocuments {
  return {
    id: 'node-1',
    parent_id: null,
    title: 'Node',
    description: null,
    default_language: 'ukr',
    order: 0,
    content_hash: null,
    summary_status: 'none',
    materials_changed: false,
    authored_documents: docs,
    children: [],
  }
}

const post = vi.spyOn(api, 'post')
const getDetail = vi.spyOn(nodesApi, 'getDetail')

function open(docs: AuthoredDocumentSummary[] = ALL) {
  useCourseStore.setState({
    tree: nodeWith(docs),
    selectedNodeId: 'node-1',
    loading: false,
    error: null,
  })
  render(<NodeDetailPanel />)
}

const arrow = (name: string) => screen.getByRole('button', { name })
const arrows = () => screen.getAllByRole('button', { name: /^Перемістити/ })
const shown = () =>
  arrows()
    .map((b) => /«(.+)» вище/.exec(b.getAttribute('aria-label') ?? '')?.[1])
    .filter(Boolean)

/** Press the arrow as a keyboard user does: focused first. */
function press(name: string) {
  arrow(name).focus()
  fireEvent.click(arrow(name))
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

beforeEach(() => {
  useCourseStore.getState().reset()
  post.mockResolvedValue({})
  getDetail.mockResolvedValue(nodeWith(ALL))
})
afterEach(() => {
  post.mockReset()
  getDetail.mockReset()
})

describe("NodeDetailPanel — the materials' order", () => {
  it.each([
    ['the third of four up', up('Лекція'), 'lecture', 1],
    ['a test down', down('Тест'), 'test', 2],
    ['a methodological material down', down('План'), 'plan', 1],
  ])('%s: its place among all of them, then the tree again', async (_, name, id, order) => {
    open()
    press(name)

    await waitFor(() => expect(getDetail).toHaveBeenCalledExactlyOnceWith('node-1'))
    expect(post).toHaveBeenCalledExactlyOnceWith(`/api/v1/documents/${id}/reorder`, { order })
  })

  it('shows the order the server gave, not one of its own', async () => {
    getDetail.mockResolvedValue(nodeWith([VIDEO, LECTURE, TEST, PLAN]))
    open()
    press(up('Лекція'))

    await waitFor(() => expect(shown()).toEqual(['Відео', 'Лекція', 'Тест', 'План']))
  })

  it('the first cannot go up, the last cannot go down', () => {
    open()
    expect(arrow(up('План'))).toBeDisabled()
    expect(arrow(down('План'))).toBeEnabled()
    expect(arrow(up('Відео'))).toBeEnabled()
    expect(arrow(down('Відео'))).toBeDisabled()
  })

  it('a single material has both arrows, neither active', () => {
    open([LECTURE])
    expect(arrows()).toHaveLength(2)
    arrows().forEach((b) => expect(b).toBeDisabled())
  })

  it('no arrow sends anything until the new order is on the screen', async () => {
    const answer = deferred<unknown>()
    const reread = deferred<NodeWithDocuments>()
    post.mockReturnValue(answer.promise)
    getDetail.mockReturnValue(reread.promise)
    open()
    press(up('Лекція'))

    arrows().forEach((b) => expect(b).toBeDisabled())
    fireEvent.click(arrow(up('Відео')))

    // Answered, but the screen still shows the old order.
    answer.resolve({})
    await waitFor(() => expect(getDetail).toHaveBeenCalled())
    arrows().forEach((b) => expect(b).toBeDisabled())
    expect(post).toHaveBeenCalledTimes(1)

    reread.resolve(nodeWith(ALL))
    await waitFor(() => expect(arrow(up('Відео'))).toBeEnabled())
  })

  it('the focus stays on the arrow of the same material', async () => {
    getDetail.mockResolvedValue(nodeWith([PLAN, LECTURE, TEST, VIDEO]))
    open()
    press(up('Лекція'))

    await waitFor(() => expect(arrow(up('Лекція'))).toBeEnabled())
    expect(arrow(up('Лекція'))).toHaveFocus()
  })

  it('at the top the focus goes to the other arrow', async () => {
    getDetail.mockResolvedValue(nodeWith([LECTURE, PLAN, TEST, VIDEO]))
    open()
    press(up('Лекція'))

    await waitFor(() => expect(arrow(down('Лекція'))).toHaveFocus())
  })

  it('a focus the author has moved elsewhere is left there', async () => {
    const answer = deferred<unknown>()
    post.mockReturnValue(answer.promise)
    getDetail.mockResolvedValue(nodeWith([LECTURE, PLAN, TEST, VIDEO]))
    open()
    press(up('Лекція'))
    const link = screen.getByRole('textbox')
    link.focus()
    answer.resolve({})

    await waitFor(() => expect(arrow(down('Лекція'))).toBeEnabled())
    expect(link).toHaveFocus()
  })

  it.each([
    [
      '409 MATERIALS_BUSY',
      new ApiError(409, 'API error 409', {
        detail: { code: 'MATERIALS_BUSY', details: 'raw' },
      }),
      BUSY,
      0,
    ],
    ['409 of another kind', new ApiError(409, 'API error 409', null), failed('Лекція'), 0],
    ['500', new ApiError(500, 'API error 500', null), failed('Лекція'), 1],
    ['no connection', new TypeError('Failed to fetch'), failed('Лекція'), 1],
  ])('%s: its words, the order stays', async (_, refusal, words, rereads) => {
    post.mockRejectedValue(refusal)
    open()
    press(up('Лекція'))

    expect(await screen.findByRole('alert')).toHaveTextContent(words)
    await waitFor(() => expect(arrow(up('Лекція'))).toBeEnabled())
    expect(shown()).toEqual(['План', 'Тест', 'Лекція', 'Відео'])
    expect(getDetail).toHaveBeenCalledTimes(rereads)
    expect(arrow(up('Лекція'))).toHaveFocus()
  })

  it.each([
    ['no answer', new TypeError('Failed to fetch')],
    ['500', new ApiError(500, 'API error 500', null)],
  ])('%s, though the server had moved it: the screen takes its order', async (_, failure) => {
    post.mockRejectedValue(failure)
    getDetail.mockResolvedValue(nodeWith([PLAN, LECTURE, TEST, VIDEO]))
    open()
    press(up('Лекція'))

    expect(await screen.findByRole('alert')).toHaveTextContent(failed('Лекція'))
    await waitFor(() => expect(shown()).toEqual(['План', 'Лекція', 'Тест', 'Відео']))
  })

  it('404: the words, and the tree without the material', async () => {
    post.mockRejectedValue(new ApiError(404, 'API error 404', { detail: 'raw' }))
    getDetail.mockResolvedValue(nodeWith([PLAN, TEST, VIDEO]))
    open()
    press(up('Лекція'))

    expect(await screen.findByRole('alert')).toHaveTextContent(failed('Лекція'))
    await waitFor(() => expect(shown()).toEqual(['План', 'Тест', 'Відео']))
  })

  it('a tree that could not be re-read leaves the arrows working', async () => {
    getDetail.mockRejectedValue(new TypeError('Failed to fetch'))
    open()
    press(up('Лекція'))

    await waitFor(() => expect(getDetail).toHaveBeenCalled())
    await waitFor(() => expect(arrow(up('Лекція'))).toBeEnabled())
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('after a re-read that failed, a press reads the tree, not moves from the old order', async () => {
    // The server has the lecture above the test; the screen does not yet.
    getDetail.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    getDetail.mockResolvedValue(nodeWith([PLAN, LECTURE, TEST, VIDEO]))
    open()
    press(up('Лекція'))
    await waitFor(() => expect(arrow(up('Відео'))).toBeEnabled())
    press(up('Відео'))

    await waitFor(() => expect(shown()).toEqual(['План', 'Лекція', 'Тест', 'Відео']))
    expect(post).toHaveBeenCalledTimes(1)

    // The order on the screen is the server's again: the next press moves.
    await waitFor(() => expect(arrow(up('Відео'))).toBeEnabled())
    press(up('Відео'))
    await waitFor(() => expect(post).toHaveBeenCalledTimes(2))
    expect(post).toHaveBeenLastCalledWith('/api/v1/documents/video/reorder', { order: 2 })
  })

  it('the next move takes the last refusal away', async () => {
    post.mockRejectedValueOnce(new ApiError(500, 'API error 500', null))
    open()
    press(up('Лекція'))
    await screen.findByRole('alert')
    press(up('Лекція'))

    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  })

  it('a name cut short is whole in the hint of its line', () => {
    open()
    expect(screen.getByText('Лекція')).toHaveAttribute('title', 'Лекція')
  })

  it("the row's buttons show under the pointer and under the keyboard focus", () => {
    open()
    expect(arrow(up('Лекція')).parentElement).toHaveClass(
      'group-hover:opacity-100',
      'group-focus-within:opacity-100',
    )
  })
})
