import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { NodeDetailPanel } from './NodeDetailPanel'
import { useCourseStore } from '../../stores/course'
import { criteriaApi } from '../../api/criteria'
import { ApiError } from '../../api/client'
import type {
  AuthoredDocumentSummary,
  NodeCriteriaComposeResponse,
  NodeCriteriaTask,
  NodeCriteriaView,
  NodeWithDocuments,
} from '../../types/api'

vi.mock('../../api/criteria', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/criteria')>()
  return {
    ...actual,
    criteriaApi: { readNode: vi.fn(), composeNode: vi.fn() },
  }
})

const COMPOSE_ALL = 'Скласти для всіх'
const UPDATE_ALL = 'Оновити всі'
const priced = (action: string, n: number) => `${action} · до ${n} юнітів`

const TEXT = {
  missing: (n: number) =>
    `Завдань без критеріїв: ${n}. Складіть їх, будь ласка, до того, як студенти почнуть здавати роботи.`,
  missingClosed: (n: number) =>
    `Завдань без критеріїв: ${n}. Студенти поки не можуть здавати за ними роботи.`,
  changed: (n: number) =>
    `Завдань, де критерії складено до змін у методичці чи описі: ${n}.`,
  composing: (n: number) =>
    `Складаємо критерії, лишилося завдань: ${n}. Це 2–3 хвилини на кожне; сторінку можна закрити. Нові матеріали оброблятимуться після цього.`,
  failed: (n: number) =>
    `Для деяких завдань скласти критерії не вдалося: ${n}. Відкрийте, будь ласка, кожне з них — там написано, що робити.`,
  will: (n: number) => `Складемо критерії для завдань: ${n}.`,
  cost: 'Спишеться справжня вартість, але не більше ніж',
  priceFailed: 'Орієнтовну вартість зараз порахувати не вдалося.',
  actionFailed:
    'Не вдалося виконати дію. Спробуйте ще раз; якщо повториться, напишіть нам.',
}

function material(
  id: string,
  overrides: Partial<AuthoredDocumentSummary> = {},
): AuthoredDocumentSummary {
  return {
    id,
    course_node_id: 'node-1',
    source_type: 'text',
    material_role: 'educational',
    task_type: 'task',
    order: 0,
    filename: `${id}.md`,
    title: null,
    source_url: `s3://bucket/${id}.md`,
    language: 'ukr',
    state: 'ready',
    processing_phase: 'ready',
    content_fingerprint: null,
    error_message: null,
    error_category: null,
    created_at: '',
    ...overrides,
  }
}

function node(overrides: Partial<NodeWithDocuments> = {}): NodeWithDocuments {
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
    authored_documents: [],
    children: [],
    ...overrides,
  }
}

function task(
  id: string,
  overrides: Partial<NodeCriteriaTask> = {},
): NodeCriteriaTask {
  return {
    document_id: id,
    node_id: 'node-1',
    title: id,
    task_type: 'task',
    status: 'ready',
    reason_code: null,
    input_changed: false,
    previous_criteria: false,
    author_edit: false,
    composing_again: false,
    again_reason_code: null,
    submissions_closed: false,
    compose_price_units: 38,
    ...overrides,
  }
}

function view(overrides: Partial<NodeCriteriaView> = {}): NodeCriteriaView {
  return {
    tasks: [],
    missing: { count: 0, price_units: 0 },
    changed: { count: 0, price_units: 0 },
    composing: 0,
    charging_enabled: true,
    available_units: 1200,
    ...overrides,
  }
}

const MISSING = view({
  tasks: [task('a', { status: 'awaiting_first_submission' })],
  missing: { count: 12, price_units: 456 },
})

function refusal(status: number, code: string, details: unknown = '') {
  return new ApiError(status, `API error ${status}`, {
    detail: { code, details },
  })
}

function serve(answer: NodeCriteriaView) {
  vi.mocked(criteriaApi.readNode).mockResolvedValue(answer)
}

function seed(tree: NodeWithDocuments, selected = tree.id) {
  act(() => {
    useCourseStore.setState({ tree, selectedNodeId: selected })
  })
}

async function flush() {
  await act(async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve()
  })
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

async function press(element: HTMLElement) {
  fireEvent.click(element)
  await flush()
}

function panel(revision = 0) {
  return (
    <MemoryRouter>
      <NodeDetailPanel descriptionRevision={revision} />
    </MemoryRouter>
  )
}

async function renderPanel() {
  const rendered = render(panel())
  await flush()
  return rendered
}

const button = (name: string) => screen.getByRole('button', { name })
const queryButton = (name: string | RegExp) =>
  screen.queryByRole('button', { name })
const dialog = () => screen.getByRole('dialog')
const block = () => screen.queryByRole('region', { name: 'Критерії' })

beforeEach(() => {
  vi.clearAllMocks()
  useCourseStore.getState().reset()
  seed(node())
})

afterEach(() => {
  vi.useRealTimers()
})

describe('section criteria — what the block says', () => {
  it('asks about the section that is open', async () => {
    serve(view())
    await renderPanel()

    expect(criteriaApi.readNode).toHaveBeenCalledExactlyOnceWith('node-1')
  })

  it('nothing to say: no block at all', async () => {
    serve(view({ tasks: [task('a')] }))
    await renderPanel()

    expect(block()).toBeNull()
  })

  it('missing and changed, each with its price', async () => {
    serve(
      view({
        missing: { count: 12, price_units: 456 },
        changed: { count: 3, price_units: 118 },
      }),
    )
    await renderPanel()

    expect(screen.getByText(TEXT.missing(12))).toBeInTheDocument()
    expect(screen.getByText(TEXT.changed(3))).toBeInTheDocument()
    expect(button(priced(COMPOSE_ALL, 456))).toBeInTheDocument()
    expect(button(priced(UPDATE_ALL, 118))).toBeInTheDocument()
  })

  it('students cannot submit for one of them: the other words', async () => {
    serve(
      view({
        tasks: [
          task('a', { status: 'awaiting_first_submission' }),
          task('b', {
            status: 'awaiting_first_submission',
            submissions_closed: true,
          }),
        ],
        missing: { count: 2, price_units: 76 },
      }),
    )
    await renderPanel()

    expect(screen.getByText(TEXT.missingClosed(2))).toBeInTheDocument()
    expect(screen.queryByText(TEXT.missing(2))).toBeNull()
  })

  it('composing: the count left, and no buttons or other words', async () => {
    serve(
      view({
        tasks: [task('a', { again_reason_code: 'limit_reached' })],
        missing: { count: 2, price_units: 76 },
        changed: { count: 1, price_units: 38 },
        composing: 4,
      }),
    )
    await renderPanel()

    expect(screen.getByText(TEXT.composing(4))).toBeInTheDocument()
    expect(queryButton(/Скласти для всіх|Оновити всі/)).toBeNull()
    expect(screen.queryByText(TEXT.missing(2))).toBeNull()
    expect(screen.queryByText(TEXT.failed(1))).toBeNull()
  })

  it('counts the tasks whose composing failed', async () => {
    serve(
      view({
        tasks: [
          task('a', {
            status: 'not_composed',
            reason_code: 'models_unavailable',
          }),
          task('b', { again_reason_code: 'composition_error' }),
          task('c', { status: 'not_composed', reason_code: 'limit_reached' }),
          task('d', {
            status: 'not_composed',
            reason_code: 'task_not_processed',
          }),
          task('e', { status: 'not_composed', reason_code: 'not_attempted' }),
        ],
      }),
    )
    await renderPanel()

    expect(screen.getByText(TEXT.failed(3))).toBeInTheDocument()
  })

  it('404: no block, no marks, no error', async () => {
    seed(node({ authored_documents: [material('a')] }))
    vi.mocked(criteriaApi.readNode).mockRejectedValue(
      new ApiError(404, 'API error 404', { detail: 'Not Found' }),
    )
    await renderPanel()

    expect(block()).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByText(/критерії складаються|без критеріїв/)).toBeNull()
    expect(button('Критерії')).toBeInTheDocument()
  })

  it('a later failure leaves the block as it was', async () => {
    serve(MISSING)
    const rendered = await renderPanel()
    vi.mocked(criteriaApi.readNode).mockRejectedValue(new ApiError(500, 'x'))

    rendered.rerender(panel(1))
    await flush()

    expect(criteriaApi.readNode).toHaveBeenCalledTimes(2)
    expect(screen.getByText(TEXT.missing(12))).toBeInTheDocument()
  })

  it('stands under the description button, and without it', async () => {
    serve(MISSING)
    await renderPanel()
    expect(block()).not.toBeNull()
    expect(screen.queryByText('Переглянути/редагувати опис')).toBeNull()

    seed(node({ summary_status: 'draft' }))
    const description = screen.getByText('Переглянути/редагувати опис')
    expect(
      description.compareDocumentPosition(block()!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })
})

describe('section criteria — composing for all', () => {
  it('the window names the count and the price, which the request carries', async () => {
    serve(MISSING)
    vi.mocked(criteriaApi.composeNode).mockResolvedValue({
      queued: ['a'],
      skipped: [],
      price_units: 456,
    })
    await renderPanel()

    await press(button(priced(COMPOSE_ALL, 456)))
    expect(screen.getByRole('dialog', { name: COMPOSE_ALL })).toBeInTheDocument()
    expect(dialog()).toHaveTextContent(TEXT.will(12))
    expect(dialog()).toHaveTextContent(`${TEXT.cost} 456 юнітів за всі разом.`)
    expect(criteriaApi.composeNode).not.toHaveBeenCalled()

    serve(view({ composing: 12 }))
    await press(
      within(dialog()).getByRole('button', {
        name: priced(COMPOSE_ALL, 456),
      }),
    )

    expect(criteriaApi.composeNode).toHaveBeenCalledExactlyOnceWith(
      'node-1',
      'missing',
      456,
    )
    expect(criteriaApi.readNode).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText(TEXT.composing(12))).toBeInTheDocument()
  })

  it('«Оновити всі» asks for the changed ones', async () => {
    serve(view({ changed: { count: 3, price_units: 118 } }))
    vi.mocked(criteriaApi.composeNode).mockResolvedValue({
      queued: ['a'],
      skipped: [],
      price_units: 118,
    })
    await renderPanel()

    await press(button(priced(UPDATE_ALL, 118)))
    await press(
      within(dialog()).getByRole('button', { name: priced(UPDATE_ALL, 118) }),
    )

    expect(criteriaApi.composeNode).toHaveBeenCalledExactlyOnceWith(
      'node-1',
      'changed',
      118,
    )
  })

  it('charging off: no numbers, none sent', async () => {
    serve(
      view({
        missing: { count: 2, price_units: 76 },
        charging_enabled: false,
        available_units: null,
      }),
    )
    vi.mocked(criteriaApi.composeNode).mockResolvedValue({
      queued: ['a'],
      skipped: [],
      price_units: null,
    })
    await renderPanel()

    await press(button(COMPOSE_ALL))
    expect(dialog()).toHaveTextContent(TEXT.will(2))
    expect(dialog()).not.toHaveTextContent('юніт')
    await press(within(dialog()).getByRole('button', { name: COMPOSE_ALL }))

    expect(criteriaApi.composeNode).toHaveBeenCalledExactlyOnceWith(
      'node-1',
      'missing',
      undefined,
    )
  })

  it('no price: no button to compose, «Оновити» reads again', async () => {
    serve(view({ missing: { count: 2, price_units: null } }))
    await renderPanel()

    expect(screen.getByText(TEXT.priceFailed)).toBeInTheDocument()
    expect(queryButton(/Скласти для всіх/)).toBeNull()

    serve(view({ missing: { count: 2, price_units: 76 } }))
    await press(button('Оновити'))
    expect(button(priced(COMPOSE_ALL, 76))).toBeInTheDocument()
  })

  it('two presses send one request', async () => {
    serve(MISSING)
    vi.mocked(criteriaApi.composeNode).mockReturnValue(new Promise(() => {}))
    await renderPanel()

    await press(button(priced(COMPOSE_ALL, 456)))
    const confirm = within(dialog()).getByRole('button', {
      name: priced(COMPOSE_ALL, 456),
    })
    // Both presses land before the screen can disable the button.
    act(() => {
      confirm.click()
      confirm.click()
    })

    expect(criteriaApi.composeNode).toHaveBeenCalledTimes(1)
  })

  async function composeAll(price = 456) {
    await press(button(priced(COMPOSE_ALL, price)))
    await press(
      within(dialog()).getByRole('button', {
        name: priced(COMPOSE_ALL, price),
      }),
    )
  }

  it('402: the numbers and the way to buy; nothing marked as composing', async () => {
    seed(node({ authored_documents: [material('a')] }))
    serve(MISSING)
    vi.mocked(criteriaApi.composeNode).mockRejectedValue(
      refusal(402, 'insufficient_units', {
        price_units: 456,
        available_units: 1,
        missing_units: 455,
      }),
    )
    await renderPanel()

    await composeAll()

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Юнітів не вистачає: потрібно до 456, а доступно 1.',
    )
    expect(
      screen.getByRole('link', { name: 'Купити юніти' }),
    ).toHaveAttribute('href', '/billing')
    expect(screen.queryByText('критерії складаються')).toBeNull()
    expect(button(priced(COMPOSE_ALL, 456))).toBeEnabled()
  })

  it('409 price_changed: the window stays; the next press sends the new number', async () => {
    serve(MISSING)
    vi.mocked(criteriaApi.composeNode).mockRejectedValueOnce(
      refusal(409, 'price_changed', {
        price_units: 500,
        shown_price_units: 456,
        available_units: 1200,
      }),
    )
    await renderPanel()

    await composeAll()

    expect(dialog()).toHaveTextContent('було до 456 юнітів, стало до 500')
    expect(criteriaApi.composeNode).toHaveBeenCalledTimes(1)

    vi.mocked(criteriaApi.composeNode).mockResolvedValue({
      queued: ['a'],
      skipped: [],
      price_units: 500,
    })
    await press(
      within(dialog()).getByRole('button', {
        name: priced(COMPOSE_ALL, 500),
      }),
    )
    expect(criteriaApi.composeNode).toHaveBeenLastCalledWith(
      'node-1',
      'missing',
      500,
    )
  })

  it('409 price_changed without a price: the section is read again', async () => {
    serve(MISSING)
    vi.mocked(criteriaApi.composeNode).mockRejectedValue(
      refusal(409, 'price_changed', {
        price_units: null,
        shown_price_units: 456,
        available_units: 1200,
      }),
    )
    await renderPanel()
    serve(view({ missing: { count: 12, price_units: null } }))

    await composeAll()

    expect(criteriaApi.readNode).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText(TEXT.priceFailed)).toBeInTheDocument()
  })

  it('nothing queued and nothing composing: it failed', async () => {
    serve(MISSING)
    vi.mocked(criteriaApi.composeNode).mockResolvedValue({
      queued: [],
      skipped: [{ document_id: 'a', reason: 'GENERATION_IN_PROGRESS' }],
      price_units: 0,
    })
    await renderPanel()

    await composeAll()

    expect(screen.getByRole('alert')).toHaveTextContent(TEXT.actionFailed)
  })

  it('nothing queued but composing: the state says it', async () => {
    serve(MISSING)
    vi.mocked(criteriaApi.composeNode).mockResolvedValue({
      queued: [],
      skipped: [],
      price_units: 0,
    })
    await renderPanel()
    serve(view({ composing: 1 }))

    await composeAll()

    expect(screen.getByText(TEXT.composing(1))).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('accepted, the read after it fails: composing, no offer to press again', async () => {
    serve(MISSING)
    vi.mocked(criteriaApi.composeNode).mockResolvedValue({
      queued: ['a', 'b'],
      skipped: [],
      price_units: 76,
    })
    const rendered = await renderPanel()
    // A read asked for before the press is still on its way.
    let late!: (value: NodeCriteriaView) => void
    vi.mocked(criteriaApi.readNode)
      .mockReturnValueOnce(
        new Promise((resolve) => {
          late = resolve
        }),
      )
      .mockRejectedValue(new ApiError(500, 'API error 500'))
    rendered.rerender(panel(1))

    await composeAll()
    await act(async () => {
      late(MISSING)
    })

    expect(screen.getByText(TEXT.composing(2))).toBeInTheDocument()
    expect(queryButton(priced(COMPOSE_ALL, 456))).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('«Оновити» in a refusal takes the refusal away', async () => {
    serve(MISSING)
    vi.mocked(criteriaApi.composeNode).mockRejectedValue(
      refusal(409, 'GENERATION_IN_PROGRESS'),
    )
    await renderPanel()
    await composeAll()
    expect(screen.getByRole('alert')).toBeInTheDocument()

    await press(button('Оновити'))

    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('section criteria — marks on the task rows', () => {
  const rows = [
    'composing',
    'again',
    'none',
    'failed',
    'unprocessed',
    'outdated',
    'edited',
    'fine',
  ]

  it('marks each task by its state, from the one request', async () => {
    seed(node({ authored_documents: rows.map((id) => material(id)) }))
    serve(
      view({
        tasks: [
          task('composing', { status: 'composing' }),
          task('again', { composing_again: true, input_changed: true }),
          task('none', { status: 'awaiting_first_submission' }),
          task('failed', {
            status: 'not_composed',
            reason_code: 'limit_reached',
          }),
          task('unprocessed', {
            status: 'not_composed',
            reason_code: 'task_not_processed',
          }),
          task('outdated', { input_changed: true }),
          task('edited', { input_changed: true, author_edit: true }),
          task('fine'),
        ],
      }),
    )
    await renderPanel()

    const marks = rows.map((id) => {
      const row = screen.getByTitle(`${id}.md`).parentElement!
      return (
        within(row).queryByText(
          /^(без критеріїв|критерії застаріли|критерії складаються)$/,
        )?.textContent ?? null
      )
    })
    expect(marks).toEqual([
      'критерії складаються',
      'критерії складаються',
      'без критеріїв',
      'без критеріїв',
      null,
      'критерії застаріли',
      null,
      null,
    ])
    expect(criteriaApi.readNode).toHaveBeenCalledTimes(1)
  })
})

describe('section criteria — when it reads again', () => {
  const tree = (
    own: Partial<AuthoredDocumentSummary> = {},
    nested: AuthoredDocumentSummary[] = [],
  ) =>
    node({
      authored_documents: [material('a', own)],
      children: [
        node({ id: 'node-2', parent_id: 'node-1', authored_documents: nested }),
      ],
    })

  it('five tree re-reads without a change send nothing', async () => {
    seed(tree())
    serve(view())
    await renderPanel()

    for (let i = 0; i < 5; i++) {
      seed(tree())
      await flush()
    }

    expect(criteriaApi.readNode).toHaveBeenCalledTimes(1)
  })

  it.each<[string, NodeWithDocuments]>([
    ['a processing phase', tree({ processing_phase: 'processing' })],
    ['a role', tree({ material_role: 'methodological' })],
    ['a nested material', tree({}, [material('b')])],
    ['a removed material', node()],
  ])('%s changed: it reads again', async (_, next) => {
    seed(tree())
    serve(view())
    await renderPanel()

    seed(next)
    await flush()

    expect(criteriaApi.readNode).toHaveBeenCalledTimes(2)
  })

  it('a saved description: it reads again', async () => {
    serve(view())
    const rendered = await renderPanel()

    rendered.rerender(panel(1))
    await flush()

    expect(criteriaApi.readNode).toHaveBeenCalledTimes(2)
  })

  it('reads every 10 s while composing; stops when done', async () => {
    vi.useFakeTimers()
    serve(view({ composing: 1 }))
    await renderPanel()

    await advance(10000)
    expect(criteriaApi.readNode).toHaveBeenCalledTimes(2)

    serve(view())
    await advance(10000)
    expect(criteriaApi.readNode).toHaveBeenCalledTimes(3)

    await advance(30000)
    expect(criteriaApi.readNode).toHaveBeenCalledTimes(3)
  })

  it('stops reading when the panel closes', async () => {
    vi.useFakeTimers()
    serve(view({ composing: 1 }))
    await renderPanel()

    act(() => useCourseStore.getState().setSelectedNodeId(null))
    await advance(30000)

    expect(criteriaApi.readNode).toHaveBeenCalledTimes(1)
  })

  it("another section: the previous one's window closes and its late answers are not drawn", async () => {
    const two = node({
      children: [node({ id: 'node-2', parent_id: 'node-1', title: 'Other' })],
    })
    seed(two)

    let answer!: (value: NodeCriteriaView) => void
    vi.mocked(criteriaApi.readNode)
      .mockResolvedValueOnce(MISSING)
      // The first section's read that is still on its way.
      .mockReturnValueOnce(
        new Promise((resolve) => {
          answer = resolve
        }),
      )
      .mockResolvedValue(view({ changed: { count: 1, price_units: 38 } }))
    let composed!: (value: NodeCriteriaComposeResponse) => void
    vi.mocked(criteriaApi.composeNode).mockReturnValue(
      new Promise((resolve) => {
        composed = resolve
      }),
    )
    const rendered = await renderPanel()
    rendered.rerender(panel(1))
    await press(button(priced(COMPOSE_ALL, 456)))
    await press(
      within(dialog()).getByRole('button', {
        name: priced(COMPOSE_ALL, 456),
      }),
    )

    act(() => useCourseStore.getState().setSelectedNodeId('node-2'))
    await flush()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText(TEXT.changed(1))).toBeInTheDocument()

    // The first section's read, then its composing, come back late; the
    // composing reads that section again.
    await act(async () => {
      answer(MISSING)
    })
    await act(async () => {
      composed({ queued: ['a'], skipped: [], price_units: 456 })
    })
    await flush()

    expect(screen.getByText(TEXT.changed(1))).toBeInTheDocument()
    expect(screen.queryByText(TEXT.missing(12))).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
