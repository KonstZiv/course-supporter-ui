import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { LessonStep } from './LessonStep'
import { portalApi, PortalApiError } from '../api/portalClient'
import type { PortalMaterialItem, PortalPresentationState } from '../types'

vi.mock('../api/portalClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/portalClient')>()
  return {
    ...actual,
    portalApi: {
      ...actual.portalApi,
      material: vi.fn(),
      submitTask: vi.fn(),
      // Stage 2b: the price before a submission. Charging off — the form as
      // it was before the price, which is what every test here holds.
      estimateTask: vi.fn().mockResolvedValue({
        price_units: 0,
        available_units: 0,
        enough: true,
        missing_units: 0,
        charging_enabled: false,
        basis: 'typical',
        paid_by: 'self',
      }),
      submissions: vi.fn(),
      base: vi.fn(),
      testStructure: vi.fn(),
      submitTest: vi.fn(),
    },
  }
})

const mockedMaterial = vi.mocked(portalApi.material)
const mockedSubmit = vi.mocked(portalApi.submitTask)
const mockedSubmissions = vi.mocked(portalApi.submissions)
const mockedBase = vi.mocked(portalApi.base)
const mockedTestStructure = vi.mocked(portalApi.testStructure)

const TASK: PortalMaterialItem = {
  id: 't1',
  kind: 'task',
  label: 'Завдання',
  source_type: 'text',
  order: 0,
  task_type: null,
  base: null,
  overlay: { presentation: null, last: null, best: null },
}
const MATERIAL: PortalMaterialItem = {
  ...TASK,
  id: 'm1',
  kind: 'material',
  overlay: null,
}

// jsdom has no scrolling; a step opened goes to the top of the page.
beforeEach(() => {
  window.scrollTo = vi.fn() as typeof window.scrollTo
})

const EXTERNAL = { kind: 'external' as const, url: 'https://x', slide_urls: null }

describe('LessonStep (c3a submit wiring)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedMaterial.mockResolvedValue(EXTERNAL)
    mockedSubmissions.mockResolvedValue([])
  })

  it('renders the submit form for a task item', async () => {
    render(<LessonStep item={TASK} number={1} total={1} onSubmitted={vi.fn()} />)
    await waitFor(() =>
      expect(screen.getByText('Здати роботу')).toBeInTheDocument(),
    )
  })

  it('renders no submit form for a regular material item', async () => {
    render(
      <LessonStep item={MATERIAL} number={1} total={1} onSubmitted={vi.fn()} />,
    )
    await waitFor(() =>
      expect(screen.getByText('Відкрити / Завантажити')).toBeInTheDocument(),
    )
    expect(screen.queryByText('Здати роботу')).not.toBeInTheDocument()
  })

  it('calls onSubmitted after a successful submit', async () => {
    mockedSubmit.mockResolvedValue({
      submission_id: 's',
      status: 'received',
      duplicate: false,
    })
    const onSubmitted = vi.fn()
    render(<LessonStep item={TASK} number={1} total={1} onSubmitted={onSubmitted} />)
    await waitFor(() =>
      expect(screen.getByLabelText('Вибрати файли')).toBeInTheDocument(),
    )
    fireEvent.change(screen.getByLabelText('Вибрати файли'), {
      target: { files: [new File(['print()'], 'a.py')] },
    })
    fireEvent.click(screen.getByRole('button', { name: /надіслати/i }))
    await waitFor(() => expect(onSubmitted).toHaveBeenCalled())
  })

  it('shows the "Мої спроби" section for a task, not for a material (c3b)', async () => {
    const { rerender } = render(
      <LessonStep item={TASK} number={1} total={1} onSubmitted={vi.fn()} />,
    )
    await waitFor(() => expect(screen.getByText('Мої спроби')).toBeInTheDocument())

    rerender(
      <LessonStep item={MATERIAL} number={1} total={1} onSubmitted={vi.fn()} />,
    )
    await waitFor(() =>
      expect(screen.getByText('Відкрити / Завантажити')).toBeInTheDocument(),
    )
    expect(screen.queryByText('Мої спроби')).not.toBeInTheDocument()
  })

  it('re-fetches the attempts list after a successful submit (Q7)', async () => {
    mockedSubmit.mockResolvedValue({
      submission_id: 's',
      status: 'received',
      duplicate: false,
    })
    render(<LessonStep item={TASK} number={1} total={1} onSubmitted={vi.fn()} />)
    await waitFor(() => expect(mockedSubmissions).toHaveBeenCalledTimes(1)) // initial
    fireEvent.change(screen.getByLabelText('Вибрати файли'), {
      target: { files: [new File(['print()'], 'a.py')] },
    })
    fireEvent.click(screen.getByRole('button', { name: /надіслати/i }))
    // reloadKey bump → the list effect re-runs → a second submissions() call.
    await waitFor(() => expect(mockedSubmissions).toHaveBeenCalledTimes(2))
  })
})

const projectTask = (base: PortalMaterialItem['base']): PortalMaterialItem => ({
  ...TASK,
  task_type: 'project',
  base,
})

const DL_BTN = /завантажити базовий проєкт/i

describe('LessonStep — project base affordance + purpose (KD18 P5)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedMaterial.mockResolvedValue(EXTERNAL)
    mockedSubmissions.mockResolvedValue([])
  })

  it('says "Проєкт" over the name of a project task', async () => {
    render(
      <LessonStep item={projectTask(null)} number={1} total={1} onSubmitted={vi.fn()} />,
    )
    await waitFor(() => expect(screen.getByText('Крок 1 з 1. Проєкт')).toBeInTheDocument())
  })

  it('homework, and no base section, for a non-project task', async () => {
    render(<LessonStep item={TASK} number={1} total={1} onSubmitted={vi.fn()} />)
    await waitFor(() => expect(screen.getByText('Мої спроби')).toBeInTheDocument())
    expect(screen.getByText('Крок 1 з 1. Домашнє завдання')).toBeInTheDocument()
    expect(screen.queryByText('Базовий проєкт')).not.toBeInTheDocument()
  })

  it('base=null (base-less project) → no base section, submit still allowed', async () => {
    render(
      <LessonStep item={projectTask(null)} number={1} total={1} onSubmitted={vi.fn()} />,
    )
    await waitFor(() => expect(screen.getByText('Крок 1 з 1. Проєкт')).toBeInTheDocument())
    expect(screen.queryByText('Базовий проєкт')).not.toBeInTheDocument()
    expect(screen.getByText('Здати роботу')).toBeInTheDocument()
  })

  it('base ready → active button; click fetches base + opens a new tab', async () => {
    mockedBase.mockResolvedValue({ original_url: 'https://s3/orig.zip?sig=1' })
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null)
    render(
      <LessonStep
        item={projectTask({ version: 1, snapshot_hash: 'h1', state: 'ready' })}
        number={1}
        total={1}
        onSubmitted={vi.fn()}
      />,
    )
    const btn = await screen.findByRole('button', { name: DL_BTN })
    expect(btn).toBeEnabled()
    fireEvent.click(btn)
    await waitFor(() => expect(mockedBase).toHaveBeenCalledWith('t1'))
    await waitFor(() =>
      expect(openSpy).toHaveBeenCalledWith('https://s3/orig.zip?sig=1', '_blank'),
    )
    openSpy.mockRestore()
  })

  it('base pending → disabled button + hint (NOT collapsed with base=null)', async () => {
    render(
      <LessonStep
        item={projectTask({ version: 1, snapshot_hash: null, state: 'pending' })}
        number={1}
        total={1}
        onSubmitted={vi.fn()}
      />,
    )
    const btn = await screen.findByRole('button', { name: DL_BTN })
    expect(btn).toBeDisabled()
    expect(screen.getByText(/готується/i)).toBeInTheDocument()
  })

  it('base failed → disabled button + hint', async () => {
    render(
      <LessonStep
        item={projectTask({ version: 2, snapshot_hash: null, state: 'failed' })}
        number={1}
        total={1}
        onSubmitted={vi.fn()}
      />,
    )
    const btn = await screen.findByRole('button', { name: DL_BTN })
    expect(btn).toBeDisabled()
    expect(screen.getByText(/не вдалося обробити/i)).toBeInTheDocument()
  })

  it.each([
    ['no base yet', new PortalApiError(404, 'x', { detail: 'No base is available for this task yet.' })],
    ['the server fails', new PortalApiError(500, 'x', { detail: 'Internal Server Error' })],
    ['the network fails', new TypeError('Failed to fetch')],
  ])('download, %s → our own words, never the server\'s', async (_, error) => {
    mockedBase.mockRejectedValue(error)
    render(
      <LessonStep
        item={projectTask({ version: 1, snapshot_hash: 'h1', state: 'ready' })}
        number={1}
        total={1}
        onSubmitted={vi.fn()}
      />,
    )
    fireEvent.click(await screen.findByRole('button', { name: DL_BTN }))
    expect(await screen.findByText('Не вдалося завантажити базовий проєкт.')).toBeInTheDocument()
    expect(screen.queryByText(/No base|Internal|Failed/)).toBeNull()
  })
})

// Task 07: a test answered with its answers. The tree decides, not the task
// type: a backend that does not send ``test_form`` — or sends it false while
// tests still go by file — keeps the file form (DD-SP-BD).
const TEST_TASK: PortalMaterialItem = { ...TASK, id: 't7', task_type: 'test' }

describe('LessonStep — форма тесту лише за test_form (задача 07)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedMaterial.mockResolvedValue(EXTERNAL)
    mockedSubmissions.mockResolvedValue([])
    mockedTestStructure.mockResolvedValue({
      version: '0a80a922' + '5e'.repeat(28),
      accepting_answers: true,
      questions: [
        {
          number: '1',
          text: 'Що виведе print(2 ** 3)?',
          options: [
            { label: 'а', text: '6' },
            { label: 'б', text: '8' },
          ],
        },
      ],
    })
  })

  it('test_form true → the test form stands in place of the file form', async () => {
    render(
      <LessonStep
        item={{ ...TEST_TASK, test_form: true }}
        number={1}
        total={1}
        onSubmitted={vi.fn()}
      />,
    )
    await waitFor(() => expect(screen.getByText('Відповіді на тест')).toBeInTheDocument())
    expect(mockedTestStructure).toHaveBeenCalledWith('t7')
    // The server answers 404 for the content of a test written in the system.
    expect(mockedMaterial).not.toHaveBeenCalled()
    expect(screen.queryByLabelText('Файл рішення')).not.toBeInTheDocument()
    // The attempts list stays below it, as for a file.
    expect(screen.getByText('Мої спроби')).toBeInTheDocument()
  })

  it('the word that the answers are sent: in view, while they are checked or until a new tick', async () => {
    const SENT = "Роботу надіслано. Зазвичай перевірка триває кілька хвилин, а коли робіт багато — трохи довше, можливо, до кількох десятків хвилин. Результат зʼявиться тут сам, сторінку можна закрити."
    const listed = (state: PortalPresentationState) =>
      mockedSubmissions.mockResolvedValue([
        {
          id: 'new',
          status: 'x',
          presentation: { state, reason_code: null },
          score: null,
          verdict: null,
          created_at: '2026-12-29T10:00:00Z',
          original_filename: null,
          rejection: null,
          not_opened: [],
          recovered_encoding: null,
          attempt_no: null,
        },
      ])
    vi.mocked(portalApi.submitTest).mockResolvedValue({
      submission_id: 'new',
      status: 'received',
      duplicate: false,
    })
    const underBar = { top: 744, bottom: 788 } as DOMRect
    const place = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(underBar)
    const shown = vi.spyOn(Element.prototype, 'scrollIntoView')
    const answer = async () => {
      fireEvent.click(screen.getByRole('checkbox', { name: 'б) 8' }))
      fireEvent.click(screen.getByRole('button', { name: /Надіслати відповіді/ }))
      expect(await screen.findByText(SENT)).toBeInTheDocument()
      expect(await screen.findByText('На перевірці')).toBeInTheDocument()
    }

    listed('in_progress')
    render(
      <LessonStep
        item={{ ...TEST_TASK, test_form: true }}
        number={1}
        total={1}
        onSubmitted={vi.fn()}
      />,
    )
    await screen.findByRole('checkbox', { name: 'б) 8' })
    await answer()
    expect(screen.getByText(SENT)).toBeInTheDocument()
    expect(shown.mock.contexts).toContain(screen.getByText(SENT))
    fireEvent.click(screen.getByRole('checkbox', { name: 'б) 8' }))
    expect(screen.queryByText(SENT)).toBeNull()
    fireEvent.click(screen.getByRole('checkbox', { name: 'б) 8' }))
    await answer()
    listed('reviewed')
    fireEvent.click(screen.getByRole('button', { name: 'Оновити список спроб' }))
    await waitFor(() => expect(screen.queryByText(SENT)).toBeNull())
    place.mockRestore()
    shown.mockRestore()
  })

  it.each([
    ['the backend sends no flag', undefined],
    ['the flag is false', false],
  ])('the test form does not appear when %s — the file form stays', async (_, flag) => {
    const item = flag === undefined ? TEST_TASK : { ...TEST_TASK, test_form: flag }
    render(<LessonStep item={item} number={1} total={1} onSubmitted={vi.fn()} />)
    await waitFor(() => expect(screen.getByLabelText('Файл рішення')).toBeInTheDocument())
    expect(screen.queryByText('Відповіді на тест')).not.toBeInTheDocument()
    expect(mockedTestStructure).not.toHaveBeenCalled()
  })

  it('a file sent from a page opened before tests took answers → told to refresh', async () => {
    // The tree said "file" when the page opened; the file door now refuses a
    // file on a test (TEST_ANSWERS_REQUIRED, the file routes' code).
    mockedSubmit.mockRejectedValue(
      new PortalApiError(422, 'x', {
        detail: {
          code: 'TEST_ANSWERS_REQUIRED',
          details:
            'This task is a test: it is answered with the answers to its questions, not with a file.',
        },
      }),
    )
    render(<LessonStep item={TEST_TASK} number={1} total={1} onSubmitted={vi.fn()} />)
    await waitFor(() => expect(screen.getByLabelText('Файл рішення')).toBeInTheDocument())
    fireEvent.change(screen.getByLabelText('Файл рішення'), {
      target: { files: [new File(['а'], 'answers.txt')] },
    })
    fireEvent.click(screen.getByRole('button', { name: /надіслати/i }))
    await waitFor(() =>
      expect(
        screen.getByText(
          'Це завдання — тест: на нього відповідають у формі тесту, файл не ' +
            'приймається. Оновіть сторінку — зʼявиться форма тесту.',
        ),
      ).toBeInTheDocument(),
    )
    expect(screen.queryByText(/answered with the answers/)).not.toBeInTheDocument()
  })
})

describe("LessonStep — the material's description", () => {
  const DESCRIPTION = 'Про змінні, **типи** та <b>оператори</b>.'

  beforeEach(() => {
    vi.clearAllMocks()
    mockedMaterial.mockResolvedValue(EXTERNAL)
    mockedSubmissions.mockResolvedValue([])
  })

  it('shows the description as plain text under the name', async () => {
    render(
      <LessonStep
        item={{ ...MATERIAL, description: DESCRIPTION }}
        number={1}
        total={1}
        onSubmitted={vi.fn()}
      />,
    )
    const shown = await screen.findByText(DESCRIPTION)
    expect(shown).toHaveClass('break-words')
    expect(shown).toBe(screen.getByTestId('material-description'))
    expect(
      screen.getByRole('heading', { name: MATERIAL.label }).compareDocumentPosition(shown) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it.each([
    ['null', null],
    ['empty', ''],
    ['blank', '  '],
    ['absent (an older backend)', undefined],
  ])('shows nothing for a description that is %s', async (_, description) => {
    render(
      <LessonStep item={{ ...MATERIAL, description }} number={1} total={1} onSubmitted={vi.fn()} />,
    )
    await screen.findByText('Відкрити / Завантажити')
    expect(screen.queryByTestId('material-description')).toBeNull()
  })
})
