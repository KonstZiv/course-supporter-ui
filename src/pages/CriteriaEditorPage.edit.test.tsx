import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { CriteriaEditorPage } from './CriteriaEditorPage'
import { LanguageProvider } from '../i18n/LanguageProvider'
import { loadPanelLanguage } from '../i18n/panelCatalogs'
import { documentsApi } from '../api/documents'
import { criteriaApi } from '../api/criteria'
import { ApiError } from '../api/client'
import type {
  AuthoredDocumentResponse,
  CriteriaView,
  Criterion,
} from '../types/api'

vi.mock('../api/documents', () => ({
  documentsApi: {
    get: vi.fn(),
  },
}))

vi.mock('../api/criteria', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/criteria')>()
  return {
    ...actual,
    criteriaApi: {
      read: vi.fn(),
      replace: vi.fn(),
      reset: vi.fn(),
    },
  }
})

function makeDoc(overrides: Partial<AuthoredDocumentResponse> = {}): AuthoredDocumentResponse {
  return {
    id: 'doc-1',
    course_node_id: 'node-1',
    course_root_id: 'root-1',
    source_type: 'code',
    material_role: 'educational',
    task_type: 'task',
    order: 0,
    filename: 'task.py',
    title: 'Двійковий пошук',
    source_url: 's3://bucket/task.py',
    language: 'ukr',
    state: 'ready',
    processing_phase: 'ready',
    file_roles: null,
    job_id: null,
    error_message: null,
    error_category: null,
    created_at: '',
    updated_at: '',
    ...overrides,
  } as AuthoredDocumentResponse
}

function makeCriterion(overrides: Partial<Criterion> = {}): Criterion {
  return {
    id: 'c1',
    text: 'Реалізувати двійковий пошук',
    evidence: 'Функція повертає індекс знайденого елемента',
    weight: 'must',
    check_method: 'model_verdict',
    soft_descent: false,
    concepts: ['Масиви', 'Алгоритми пошуку'],
    mandatory_points: [],
    must_by_author: null,
    ...overrides,
  }
}

function makeReadyView(criteriaList: Criterion[] = [makeCriterion()]): CriteriaView {
  return {
    status: 'ready',
    concepts: ['Масиви', 'Алгоритми пошуку', 'Рекурсія'],
    in_force: {
      layer: 'model',
      criteria: criteriaList,
    },
    model: criteriaList,
    author: null,
  }
}

function renderPage(documentId = 'doc-1') {
  const router = createMemoryRouter(
    [
      {
        path: '/task/:documentId/criteria',
        element: <CriteriaEditorPage />,
      },
      {
        path: '/course/:courseId',
        element: <div>Course Page</div>,
      },
    ],
    {
      initialEntries: [`/task/${documentId}/criteria`],
    },
  )
  return render(<RouterProvider router={router} />)
}

describe('CriteriaEditorPage — A3 Правка й збереження (spec §3 К7, К8, К10, К11)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(documentsApi.get).mockResolvedValue(makeDoc())
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('opens edit mode when clicking "Правити перелік"', async () => {
    vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView())
    renderPage()

    const editBtn = await screen.findByRole('button', { name: 'Правити перелік' })
    fireEvent.click(editBtn)

    expect(screen.getByRole('button', { name: 'Зберегти перелік' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Скасувати' })).toBeInTheDocument()
    expect(screen.getByText('Немає змін')).toBeInTheDocument()
  })

  describe('Перемикач "Обов\'язковий для заліку" (MandatorySwitch) та вага', () => {
    it('is visible only when weight is "must", and hidden for "should" or "may"', async () => {
      const c1 = makeCriterion({ weight: 'must' })
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView([c1]))
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))

      // Visible for must
      expect(screen.getByRole('switch', { name: "Зробити обов'язковим для заліку" })).toBeInTheDocument()

      // Switch weight to "бажаний"
      fireEvent.click(screen.getByRole('radio', { name: 'бажаний' }))

      // Hidden for should
      expect(screen.queryByRole('switch', { name: "Зробити обов'язковим для заліку" })).toBeNull()

      // Switch weight to "додатковий"
      fireEvent.click(screen.getByRole('radio', { name: 'додатковий' }))
      expect(screen.queryByRole('switch', { name: "Зробити обов'язковим для заліку" })).toBeNull()
    })

    it('lowering weight clears the mandatory mark', async () => {
      const c1 = makeCriterion({ weight: 'must', must_by_author: true })
      const view: CriteriaView = {
        ...makeReadyView([c1]),
        in_force: { layer: 'author', criteria: [c1] },
      }
      vi.mocked(criteriaApi.read).mockResolvedValue(view)
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))

      const sw = screen.getByRole('switch', { name: "Зробити обов'язковим для заліку" })
      expect(sw).toHaveAttribute('aria-checked', 'true')

      // Lower weight to "бажаний"
      fireEvent.click(screen.getByRole('radio', { name: 'бажаний' }))

      // Raise weight back to "головний" -> switch should be off (cleared)
      fireEvent.click(screen.getByRole('radio', { name: 'головний' }))
      const sw2 = screen.getByRole('switch', { name: "Зробити обов'язковим для заліку" })
      expect(sw2).toHaveAttribute('aria-checked', 'false')
    })

    it('П1: new criterion and criterion raised to must have switch off by default', async () => {
      const c1 = makeCriterion({ weight: 'should' })
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView([c1]))
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))

      // 1. Existing criterion raised to must
      fireEvent.click(screen.getByRole('radio', { name: 'головний' }))
      const sw1 = screen.getByRole('switch', { name: "Зробити обов'язковим для заліку" })
      expect(sw1).toHaveAttribute('aria-checked', 'false')

      // 2. Add new criterion
      fireEvent.click(screen.getByRole('button', { name: 'Додати критерій' }))
      const switches = screen.getAllByRole('radio', { name: 'головний' })
      // Click must on the newly added second card
      fireEvent.click(switches[1]!)
      const sw2 = screen.getAllByRole('switch', { name: "Зробити обов'язковим для заліку" })[1]!
      expect(sw2).toHaveAttribute('aria-checked', 'false')
    })
  })

  describe('Спосіб перевірки code_test', () => {
    it('is only available when task_type is project', async () => {
      // 1. Task type = task -> code_test option not present
      vi.mocked(documentsApi.get).mockResolvedValue(makeDoc({ task_type: 'task' }))
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView())
      const { unmount } = renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))
      expect(screen.queryByText(/Запуск коду \(лише проєкт\)/)).toBeNull()

      unmount()

      // 2. Task type = project -> code_test option is present
      vi.mocked(documentsApi.get).mockResolvedValue(makeDoc({ task_type: 'project' }))
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))
      expect(screen.getByText(/Запуск коду \(лише проєкт\)/)).toBeInTheDocument()
    })
  })

  describe('Обов\'язкові пункти (mandatory_points)', () => {
    it('appear when check_method changed to mandatory_points and disappear when switched away', async () => {
      const c1 = makeCriterion({ check_method: 'model_verdict', mandatory_points: [] })
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView([c1]))
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))

      const methodSelect = screen.getByRole('combobox')
      // Switch to mandatory_points
      fireEvent.change(methodSelect, { target: { value: 'mandatory_points' } })

      // Auto-added 1 empty point
      expect(screen.getByPlaceholderText('Що має бути в роботі')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Додати пункт' })).toBeInTheDocument()

      // Switch back to model_verdict (point is empty, so no confirm dialog)
      fireEvent.change(methodSelect, { target: { value: 'model_verdict' } })
      expect(screen.queryByPlaceholderText('Що має бути в роботі')).toBeNull()
    })

    it('prompts confirm dialog when switching away from mandatory_points with non-empty points', async () => {
      const c1 = makeCriterion({
        check_method: 'mandatory_points',
        mandatory_points: [{ id: 'pt1', text: 'Пункт 1' }],
      })
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView([c1]))
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))

      const methodSelect = screen.getByRole('combobox')
      // Try switching to model_verdict
      fireEvent.change(methodSelect, { target: { value: 'model_verdict' } })

      // Confirm dialog appears
      const dialog = screen.getByRole('dialog')
      expect(within(dialog).getByText("Прибрати обов'язкові пункти?")).toBeInTheDocument()
      expect(
        within(dialog).getByText('Інший спосіб перевірки не має пунктів: їх буде прибрано з цього критерію.'),
      ).toBeInTheDocument()

      // Cancel keeps points
      fireEvent.click(within(dialog).getByRole('button', { name: 'Скасувати' }))
      expect(screen.getByDisplayValue('Пункт 1')).toBeInTheDocument()

      // Try switching again and confirm
      fireEvent.change(methodSelect, { target: { value: 'model_verdict' } })
      const dialog2 = screen.getByRole('dialog')
      fireEvent.click(within(dialog2).getByRole('button', { name: "Прибрати обов'язкові пункти" }))

      expect(screen.queryByDisplayValue('Пункт 1')).toBeNull()
      expect(screen.queryByPlaceholderText('Що має бути в роботі')).toBeNull()
    })
  })

  describe('Межі (Limits)', () => {
    it('disables remove button when only 1 criterion remains', async () => {
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView([makeCriterion()]))
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))

      const removeBtn = screen.getByRole('button', { name: 'Прибрати критерій c1' })
      expect(removeBtn).toBeDisabled()
      expect(removeBtn).toHaveAttribute(
        'title',
        'У переліку має бути хоча б один критерій. Щоб повернутися до переліку системи, скористайтеся «Повернути перелік системи».',
      )
    })

    it('enforces character limits on text and evidence', async () => {
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView([makeCriterion()]))
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))

      const textInput = screen.getByDisplayValue('Реалізувати двійковий пошук')
      fireEvent.change(textInput, { target: { value: ' ' } })
      expect(screen.getByText('Впишіть, що перевірити.')).toBeInTheDocument()

      fireEvent.change(textInput, { target: { value: 'a'.repeat(601) } })
      expect(screen.getByText('Задовго: до 600 знаків.')).toBeInTheDocument()

      const saveBtn = screen.getByRole('button', { name: 'Зберегти перелік' })
      expect(saveBtn).toHaveAttribute('aria-disabled', 'true')
      expect(saveBtn).toHaveAttribute('title', 'Щоб зберегти перелік, виправте позначені місця.')
    })
  })

  describe('Збереження та тіло PUT (spec 3.К8, 5.A3)', () => {
    it('sends PUT with explicit must_by_author, without soft_descent, and new items without id', async () => {
      const c1 = makeCriterion({
        id: 'c1',
        weight: 'must',
        soft_descent: false,
        must_by_author: false,
      })
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView([c1]))
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))

      // Toggle switch to true on first criterion
      const sw = screen.getByRole('switch', { name: "Зробити обов'язковим для заліку" })
      fireEvent.click(sw)

      // Add a new criterion
      fireEvent.click(screen.getByRole('button', { name: 'Додати критерій' }))
      const textareas = screen.getAllByRole('textbox')
      // Fill text and evidence of the newly added criterion
      fireEvent.change(textareas[2]!, { target: { value: 'Новий критерій перевірки' } })
      fireEvent.change(textareas[3]!, { target: { value: 'Новий результат виконання' } })

      const savedResponse: CriteriaView = {
        status: 'ready',
        in_force: {
          layer: 'author',
          criteria: [
            {
              ...c1,
              must_by_author: true,
            },
            {
              id: 'c2_new',
              text: 'Новий критерій перевірки',
              evidence: 'Новий результат виконання',
              weight: 'should',
              check_method: 'model_verdict',
              soft_descent: false,
              concepts: [],
              mandatory_points: [],
              must_by_author: null,
            },
          ],
        },
        model: [c1],
        author: [],
      }

      vi.mocked(criteriaApi.replace).mockResolvedValue(savedResponse)

      const saveBtn = screen.getByRole('button', { name: 'Зберегти перелік' })
      expect(saveBtn).not.toBeDisabled()
      fireEvent.click(saveBtn)

      await waitFor(() => {
        expect(criteriaApi.replace).toHaveBeenCalledWith('doc-1', {
          criteria: [
            {
              id: 'c1',
              text: 'Реалізувати двійковий пошук',
              evidence: 'Функція повертає індекс знайденого елемента',
              weight: 'must',
              check_method: 'model_verdict',
              concepts: ['Масиви', 'Алгоритми пошуку'],
              mandatory_points: [],
              must_by_author: true,
            },
            {
              text: 'Новий критерій перевірки',
              evidence: 'Новий результат виконання',
              weight: 'should',
              check_method: 'model_verdict',
              concepts: [],
              mandatory_points: [],
            },
          ],
        })
      })

      // Form closes and displays K4 from response
      expect(await screen.findByText('Ваш перелік')).toBeInTheDocument()
      expect(screen.getByText('Перелік збережено: наступні роботи перевірятимуться за ним.')).toBeInTheDocument()
    })
  })

  describe('Відмови сервера К10 для PUT', () => {
    it('handles 422 UNKNOWN_CRITERION_ID: shows banner, refresh button, keeps form open', async () => {
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView())
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))
      const textInput = screen.getByDisplayValue('Реалізувати двійковий пошук')
      fireEvent.change(textInput, { target: { value: 'Змінений текст' } })

      vi.mocked(criteriaApi.replace).mockRejectedValue(
        new ApiError(422, 'Unprocessable Entity', {
          detail: { code: 'UNKNOWN_CRITERION_ID', details: 'Criterion changed' },
        }),
      )

      fireEvent.click(screen.getByRole('button', { name: 'Зберегти перелік' }))

      expect(
        await screen.findByText(
          'Перелік не збережено: поки ви правили, він змінився — наприклад, в іншій вкладці. Ваші зміни лишаються на екрані; оновіть перелік і внесіть їх ще раз.',
        ),
      ).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Оновити перелік' })).toBeInTheDocument()
      // Form remains open with edits
      expect(screen.getByDisplayValue('Змінений текст')).toBeInTheDocument()
    })

    it('handles 422 CHECK_METHOD_NOT_ADMITTED with field highlight', async () => {
      vi.mocked(documentsApi.get).mockResolvedValue(makeDoc({ task_type: 'project' }))
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView())
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))
      fireEvent.change(screen.getByRole('combobox'), { target: { value: 'code_test' } })

      vi.mocked(criteriaApi.replace).mockRejectedValue(
        new ApiError(422, 'Unprocessable Entity', {
          detail: { code: 'CHECK_METHOD_NOT_ADMITTED', details: 'Not allowed' },
        }),
      )

      fireEvent.click(screen.getByRole('button', { name: 'Зберегти перелік' }))

      expect(
        await screen.findByText(
          'Перевірка запуском коду можлива лише в проєкті. Виберіть інший спосіб перевірки в позначених критеріях.',
        ),
      ).toBeInTheDocument()
      expect(screen.getByRole('combobox')).toHaveAttribute('aria-invalid', 'true')
    })

    it('handles 422 array: highlights invalid field', async () => {
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView())
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))
      const textInput = screen.getByDisplayValue('Реалізувати двійковий пошук')
      fireEvent.change(textInput, { target: { value: 'Змінений текст' } })

      vi.mocked(criteriaApi.replace).mockRejectedValue(
        new ApiError(422, 'Unprocessable Entity', {
          detail: [
            {
              loc: ['body', 'criteria', 0, 'text'],
              msg: 'Field error',
              type: 'value_error',
            },
          ],
        }),
      )

      fireEvent.click(screen.getByRole('button', { name: 'Зберегти перелік' }))

      expect(
        await screen.findByText('Перелік не збережено: виправте позначене червоним нижче.'),
      ).toBeInTheDocument()
      expect(screen.getByDisplayValue('Змінений текст')).toHaveAttribute('aria-invalid', 'true')
    })

    it('handles network failure with failed.save banner and keeps changes', async () => {
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView())
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))
      const textInput = screen.getByDisplayValue('Реалізувати двійковий пошук')
      fireEvent.change(textInput, { target: { value: 'Змінений текст' } })

      vi.mocked(criteriaApi.replace).mockRejectedValue(new TypeError('Network Error'))

      fireEvent.click(screen.getByRole('button', { name: 'Зберегти перелік' }))

      expect(
        await screen.findByText(
          'Не вдалося зберегти перелік. Перевірте з\'єднання й спробуйте ще раз — ваші зміни лишаються на екрані.',
        ),
      ).toBeInTheDocument()
      expect(screen.getByDisplayValue('Змінений текст')).toBeInTheDocument()
    })
  })

  describe('Захист виходу з незбереженим (useLeaveGuard)', () => {
    it('asks confirmation on cancel when form is dirty', async () => {
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView())
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))

      // When clean, cancel closes immediately
      fireEvent.click(screen.getByRole('button', { name: 'Скасувати' }))
      expect(screen.queryByText('Піти без збереження?')).toBeNull()

      // Re-enter edit mode and make dirty
      fireEvent.click(screen.getByRole('button', { name: 'Правити перелік' }))
      const textInput = screen.getByDisplayValue('Реалізувати двійковий пошук')
      fireEvent.change(textInput, { target: { value: 'Новий текст' } })

      // Cancel now prompts
      fireEvent.click(screen.getByRole('button', { name: 'Скасувати' }))
      expect(screen.getByText('Піти без збереження?')).toBeInTheDocument()
      expect(
        screen.getByText('Зміни в переліку не збережено — їх буде втрачено.'),
      ).toBeInTheDocument()

      // Click "Лишитися" -> stays in edit mode
      fireEvent.click(screen.getByRole('button', { name: 'Лишитися' }))
      expect(screen.getByDisplayValue('Новий текст')).toBeInTheDocument()

      // Click "Скасувати" then "Піти без збереження" -> leaves
      fireEvent.click(screen.getByRole('button', { name: 'Скасувати' }))
      fireEvent.click(screen.getByRole('button', { name: 'Піти без збереження' }))
      expect(screen.queryByDisplayValue('Новий текст')).toBeNull()
    })
  })

  describe('Г-29: Критерії — правки після перевірки', () => {
    it('ваги показують нові назви без чисел (перегляд і правка)', async () => {
      const c1 = makeCriterion({ id: 'c1', weight: 'must' })
      const c2 = makeCriterion({ id: 'c2', weight: 'should' })
      const c3 = makeCriterion({ id: 'c3', weight: 'may' })
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView([c1, c2, c3]))
      renderPage()

      // Read mode: check badges
      expect(await screen.findByText('головний')).toBeInTheDocument()
      expect(screen.getByText('бажаний')).toBeInTheDocument()
      expect(screen.getByText('додатковий')).toBeInTheDocument()

      // Edit mode: check radios
      fireEvent.click(screen.getByRole('button', { name: 'Правити перелік' }))
      expect(screen.getAllByRole('radio', { name: 'головний' }).length).toBeGreaterThan(0)
      expect(screen.getAllByRole('radio', { name: 'бажаний' }).length).toBeGreaterThan(0)
      expect(screen.getAllByRole('radio', { name: 'додатковий' }).length).toBeGreaterThan(0)
    })

    it('вибір понять: згорнуто за замовчуванням, видно лише вибрані, «×» прибирає, «Додати поняття» розгортає, пошук фільтрує, клік додає, «Згорнути» згортає, при 10 вибраних кнопка вимкнена', async () => {
      const c1 = makeCriterion({
        id: 'c1',
        concepts: ['Масиви'],
      })
      const view: CriteriaView = {
        ...makeReadyView([c1]),
        concepts: ['Масиви', 'Алгоритми пошуку', 'Рекурсія', 'Графи', 'Стек'],
      }
      vi.mocked(criteriaApi.read).mockResolvedValue(view)
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))

      // 1. Згорнуто за замовчуванням: поле пошуку не видно, кнопка "Додати поняття" є
      expect(screen.queryByPlaceholderText('Знайти поняття')).toBeNull()
      const addConceptBtn = screen.getByRole('button', { name: 'Додати поняття' })
      expect(addConceptBtn).toBeInTheDocument()

      // 2. Видно лише вибрані поняття з «×»
      expect(screen.getByText('Масиви')).toBeInTheDocument()
      expect(screen.queryByText('Алгоритми пошуку')).toBeNull()
      const removeBtn = screen.getByRole('button', { name: '× Масиви' })
      expect(removeBtn).toBeInTheDocument()

      // 3. «×» прибирає
      fireEvent.click(removeBtn)
      expect(screen.getByText('Поняття не вибрано')).toBeInTheDocument()
      expect(screen.queryByText('Масиви')).toBeNull()

      // 4. «Додати поняття» розгортає
      fireEvent.click(screen.getByRole('button', { name: 'Додати поняття' }))
      const searchInput = screen.getByPlaceholderText('Знайти поняття')
      expect(searchInput).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Алгоритми пошуку' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Рекурсія' })).toBeInTheDocument()

      // 5. Пошук фільтрує (без урахування регістру, за входженням)
      fireEvent.change(searchInput, { target: { value: 'рек' } })
      expect(screen.getByRole('button', { name: 'Рекурсія' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Алгоритми пошуку' })).toBeNull()

      // 6. Клік додає
      fireEvent.click(screen.getByRole('button', { name: 'Рекурсія' }))
      // Тепер 'Рекурсія' вибрана
      expect(screen.getByRole('button', { name: '× Рекурсія' })).toBeInTheDocument()

      // 7. «Згорнути» згортає
      const collapseBtn = screen.getByRole('button', { name: 'Згорнути' })
      fireEvent.click(collapseBtn)
      expect(screen.queryByPlaceholderText('Знайти поняття')).toBeNull()
      expect(screen.getByRole('button', { name: 'Додати поняття' })).toBeInTheDocument()
    })

    it('при 10 вибраних поняттях кнопка «Додати поняття» вимкнена', async () => {
      const tenConcepts = Array.from({ length: 10 }, (_, i) => `Поняття ${i + 1}`)
      const view10: CriteriaView = {
        ...makeReadyView([makeCriterion({ id: 'c10', concepts: tenConcepts })]),
        concepts: [...tenConcepts, 'Зайве поняття'],
      }
      vi.mocked(criteriaApi.read).mockResolvedValue(view10)
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))
      const addBtn10 = screen.getByRole('button', { name: 'Додати поняття' })
      expect(addBtn10).toBeDisabled()
    })

    it('смуга: рядок правила без truncate', async () => {
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView())
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))

      // Text of pass rule in EditorBar
      const ruleText = screen.getByText(/Роботу зараховано, коли бал не менший за/)
      expect(ruleText).toBeInTheDocument()
      expect(ruleText).not.toHaveClass('truncate')
    })

    it('нова картка — без помилок до blur, після blur порожнього поля — помилка; після «Зберегти перелік» — помилки видно', async () => {
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView([makeCriterion()]))
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))

      // Add a new criterion card
      fireEvent.click(screen.getByRole('button', { name: 'Додати критерій' }))

      // 1. До blur — без помилок
      expect(screen.queryByText('Впишіть, що перевірити.')).toBeNull()
      expect(screen.queryByText('Впишіть ознаку виконання.')).toBeNull()

      const textareas = screen.getAllByRole('textbox')
      // Second criterion text field is index 2, evidence is index 3
      const newCardTextInput = textareas[2]!
      const newCardEvidenceInput = textareas[3]!

      expect(newCardTextInput).not.toHaveClass('border-coral')
      expect(newCardEvidenceInput).not.toHaveClass('border-coral')

      // 2. Після blur порожнього поля — помилка
      fireEvent.blur(newCardTextInput)
      expect(screen.getByText('Впишіть, що перевірити.')).toBeInTheDocument()
      expect(newCardTextInput).toHaveClass('border-coral')
      // evidence ще не чіпали
      expect(screen.queryByText('Впишіть ознаку виконання.')).toBeNull()
      expect(newCardEvidenceInput).not.toHaveClass('border-coral')

      // 3. Після «Зберегти перелік» — помилки видно на обох полях
      const saveBtn = screen.getByRole('button', { name: 'Зберегти перелік' })
      fireEvent.click(saveBtn)

      expect(screen.getByText('Впишіть, що перевірити.')).toBeInTheDocument()
      expect(screen.getByText('Впишіть ознаку виконання.')).toBeInTheDocument()
      expect(newCardTextInput).toHaveClass('border-coral')
      expect(newCardEvidenceInput).toHaveClass('border-coral')
    })
  })

  describe('Г-29д: Клік по вимкненому «Зберегти» не зберігає', () => {
    it('(а) режим правки без змін — клік «Зберегти перелік» не викликає replace/PUT', async () => {
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView([makeCriterion()]))
      vi.mocked(criteriaApi.replace).mockClear()
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))
      const saveBtn = screen.getByRole('button', { name: 'Зберегти перелік' })
      expect(saveBtn).toBeDisabled()

      fireEvent.click(saveBtn)
      expect(criteriaApi.replace).not.toHaveBeenCalled()
    })

    it('(б) нова порожня картка — клік «Зберегти перелік» показує помилки полів і не викликає PUT', async () => {
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView([makeCriterion()]))
      vi.mocked(criteriaApi.replace).mockClear()
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))
      fireEvent.click(screen.getByRole('button', { name: 'Додати критерій' }))

      // До кліку — помилок немає
      expect(screen.queryByText('Впишіть, що перевірити.')).toBeNull()

      const saveBtn = screen.getByRole('button', { name: 'Зберегти перелік' })
      expect(saveBtn).not.toBeDisabled()
      expect(saveBtn).toHaveAttribute('aria-disabled', 'true')

      fireEvent.click(saveBtn)
      expect(screen.getByText('Впишіть, що перевірити.')).toBeInTheDocument()
      expect(screen.getByText('Впишіть ознаку виконання.')).toBeInTheDocument()
      expect(criteriaApi.replace).not.toHaveBeenCalled()
    })

    it('(в) чинні зміни — клік викликає PUT один раз', async () => {
      const c1 = makeCriterion({ id: 'c1' })
      const savedResponse: CriteriaView = {
        ...makeReadyView([c1]),
        in_force: { layer: 'author', criteria: [c1] },
      }
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView([c1]))
      vi.mocked(criteriaApi.replace).mockResolvedValue(savedResponse)
      vi.mocked(criteriaApi.replace).mockClear()
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))
      const textInput = screen.getByDisplayValue('Реалізувати двійковий пошук')
      fireEvent.change(textInput, { target: { value: 'Оновлений текст критерію' } })

      const saveBtn = screen.getByRole('button', { name: 'Зберегти перелік' })
      expect(saveBtn).not.toBeDisabled()
      expect(saveBtn).not.toHaveAttribute('aria-disabled')

      fireEvent.click(saveBtn)
      expect(criteriaApi.replace).toHaveBeenCalledTimes(1)
    })

    it('(г) під час збереження і при 429 — клік нічого не робить', async () => {
      // 1. Під час збереження (saving: true)
      let resolvePromise!: (val: CriteriaView) => void
      const pendingPromise = new Promise<CriteriaView>((resolve) => {
        resolvePromise = resolve
      })
      const c1 = makeCriterion({ id: 'c1' })
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView([c1]))
      vi.mocked(criteriaApi.replace).mockReturnValue(pendingPromise)
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))
      const textInput = screen.getByDisplayValue('Реалізувати двійковий пошук')
      fireEvent.change(textInput, { target: { value: 'Текст під час збереження' } })

      const saveBtn = screen.getByRole('button', { name: 'Зберегти перелік' })
      fireEvent.click(saveBtn)
      expect(criteriaApi.replace).toHaveBeenCalledTimes(1)
      expect(saveBtn).toBeDisabled()

      // Клік під час збереження не викликає новий PUT
      fireEvent.click(saveBtn)
      expect(criteriaApi.replace).toHaveBeenCalledTimes(1)

      // Завершуємо запит
      resolvePromise(makeReadyView([c1]))

      // 2. При 429 (rateLimited: true)
      vi.mocked(criteriaApi.replace).mockClear()
      const error429 = new ApiError(429, 'Too Many Requests', {})
      vi.mocked(criteriaApi.replace).mockRejectedValueOnce(error429)

      renderPage()
      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))
      const textInput2 = screen.getByDisplayValue('Реалізувати двійковий пошук')
      fireEvent.change(textInput2, { target: { value: 'Текст для 429' } })

      const saveBtn2 = screen.getByRole('button', { name: 'Зберегти перелік' })
      expect(saveBtn2).not.toBeDisabled()
      fireEvent.click(saveBtn2)

      await waitFor(() => {
        expect(saveBtn2).toBeDisabled()
      })

      // Клік при 429 не викликає додаткового PUT
      fireEvent.click(saveBtn2)
      expect(criteriaApi.replace).toHaveBeenCalledTimes(1)
    })
  })

  describe('Позначка «Де видно виконання» (scope) у редакторі', () => {
    it('changing only criterion scope enables "Зберегти перелік" and sends scope in PUT', async () => {
      const c1 = makeCriterion({
        id: 'c1',
        check_method: 'model_verdict',
        scope: null,
      })
      const savedView: CriteriaView = {
        ...makeReadyView([{ ...c1, scope: 'place' }]),
        in_force: { layer: 'author', criteria: [{ ...c1, scope: 'place' }] },
      }
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView([c1]))
      vi.mocked(criteriaApi.replace).mockResolvedValue(savedView)
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))

      const scopeGroup = screen.getByRole('radiogroup', { name: 'Де видно виконання' })
      const placeRadio = within(scopeGroup).getByRole('radio', { name: 'В одному місці роботи' })
      const workRadio = within(scopeGroup).getByRole('radio', { name: 'У всій роботі' })
      expect(placeRadio).toHaveAttribute('aria-checked', 'false')
      expect(workRadio).toHaveAttribute('aria-checked', 'false')

      expect(screen.getByRole('button', { name: 'Зберегти перелік' })).toBeDisabled()

      fireEvent.click(placeRadio)
      expect(placeRadio).toHaveAttribute('aria-checked', 'true')

      const saveBtn = screen.getByRole('button', { name: 'Зберегти перелік' })
      expect(saveBtn).not.toBeDisabled()
      fireEvent.click(saveBtn)

      await waitFor(() => {
        expect(criteriaApi.replace).toHaveBeenCalledTimes(1)
      })
      const payload = vi.mocked(criteriaApi.replace).mock.calls[0]![1]
      expect(payload.criteria[0]!.scope).toBe('place')
    })

    it('switching to mandatory_points carries criterion scope onto initial point, new added point starts unmarked, and PUT omits criterion scope', async () => {
      const c1 = makeCriterion({
        id: 'c1',
        check_method: 'model_verdict',
        scope: 'work',
      })
      const savedView: CriteriaView = {
        ...makeReadyView([
          {
            ...c1,
            check_method: 'mandatory_points',
            scope: null,
            mandatory_points: [
              { id: 'p1', text: 'Перший пункт', scope: 'work' },
              { id: 'p2', text: 'Другий пункт', scope: null },
            ],
          },
        ]),
        in_force: {
          layer: 'author',
          criteria: [
            {
              ...c1,
              check_method: 'mandatory_points',
              scope: null,
              mandatory_points: [
                { id: 'p1', text: 'Перший пункт', scope: 'work' },
                { id: 'p2', text: 'Другий пункт', scope: null },
              ],
            },
          ],
        },
      }
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView([c1]))
      vi.mocked(criteriaApi.replace).mockResolvedValue(savedView)
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))
      const methodSelect = screen.getByRole('combobox')

      // Switch to mandatory_points -> criterion scope disappears; first point inherits 'work'
      fireEvent.change(methodSelect, { target: { value: 'mandatory_points' } })
      expect(screen.queryByRole('radiogroup', { name: 'Де видно виконання' })).toBeNull()
      const pt1Group = screen.getByRole('radiogroup', { name: 'Де видно виконання 1' })
      expect(within(pt1Group).getByRole('radio', { name: 'В одному місці роботи' })).toHaveAttribute('aria-checked', 'false')
      expect(within(pt1Group).getByRole('radio', { name: 'У всій роботі' })).toHaveAttribute('aria-checked', 'true')

      // Fill first point and add a second point -> second point starts unmarked
      fireEvent.change(screen.getByPlaceholderText('Що має бути в роботі'), {
        target: { value: 'Перший пункт' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Додати пункт' }))
      const pt2Group = screen.getByRole('radiogroup', { name: 'Де видно виконання 2' })
      expect(within(pt2Group).getByRole('radio', { name: 'В одному місці роботи' })).toHaveAttribute('aria-checked', 'false')
      expect(within(pt2Group).getByRole('radio', { name: 'У всій роботі' })).toHaveAttribute('aria-checked', 'false')
      fireEvent.change(screen.getAllByPlaceholderText('Що має бути в роботі')[1]!, {
        target: { value: 'Другий пункт' },
      })

      fireEvent.click(screen.getByRole('button', { name: 'Зберегти перелік' }))
      await waitFor(() => {
        expect(criteriaApi.replace).toHaveBeenCalledTimes(1)
      })
      const payload = vi.mocked(criteriaApi.replace).mock.calls[0]![1]
      expect('scope' in payload.criteria[0]!).toBe(false)
      expect(payload.criteria[0]!.mandatory_points).toEqual([
        { text: 'Перший пункт', scope: 'work' },
        { text: 'Другий пункт' },
      ])
      expect('scope' in payload.criteria[0]!.mandatory_points![1]!).toBe(false)
    })

    it('switching unmarked criterion to mandatory_points leaves point unmarked, and switching back starts criterion unmarked', async () => {
      const c1 = makeCriterion({
        id: 'c1',
        check_method: 'model_verdict',
        scope: null,
      })
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView([c1]))
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))
      const methodSelect = screen.getByRole('combobox')

      fireEvent.change(methodSelect, { target: { value: 'mandatory_points' } })
      const pt1Group = screen.getByRole('radiogroup', { name: 'Де видно виконання 1' })
      expect(within(pt1Group).getByRole('radio', { name: 'В одному місці роботи' })).toHaveAttribute('aria-checked', 'false')
      expect(within(pt1Group).getByRole('radio', { name: 'У всій роботі' })).toHaveAttribute('aria-checked', 'false')

      // Mark point 1, then switch back to model_verdict -> criterion scope starts unmarked
      fireEvent.click(within(pt1Group).getByRole('radio', { name: 'В одному місці роботи' }))
      fireEvent.change(methodSelect, { target: { value: 'model_verdict' } })
      const scopeGroup = screen.getByRole('radiogroup', { name: 'Де видно виконання' })
      expect(within(scopeGroup).getByRole('radio', { name: 'В одному місці роботи' })).toHaveAttribute('aria-checked', 'false')
      expect(within(scopeGroup).getByRole('radio', { name: 'У всій роботі' })).toHaveAttribute('aria-checked', 'false')
    })

    it('editing a mandatory point scope enables save and omits criterion scope in PUT', async () => {
      const c1 = makeCriterion({
        id: 'c1',
        check_method: 'mandatory_points',
        mandatory_points: [
          { id: 'p1', text: 'Перший пункт', scope: null },
          { id: 'p2', text: 'Другий пункт', scope: 'place' },
        ],
      })
      const savedView: CriteriaView = {
        ...makeReadyView([c1]),
        in_force: { layer: 'author', criteria: [c1] },
      }
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView([c1]))
      vi.mocked(criteriaApi.replace).mockResolvedValue(savedView)
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))
      expect(screen.getByRole('button', { name: 'Зберегти перелік' })).toBeDisabled()

      const pt1Group = screen.getByRole('radiogroup', { name: 'Де видно виконання 1' })
      fireEvent.click(within(pt1Group).getByRole('radio', { name: 'У всій роботі' }))

      const saveBtn = screen.getByRole('button', { name: 'Зберегти перелік' })
      expect(saveBtn).not.toBeDisabled()
      fireEvent.click(saveBtn)

      await waitFor(() => {
        expect(criteriaApi.replace).toHaveBeenCalledTimes(1)
      })
      const payload = vi.mocked(criteriaApi.replace).mock.calls[0]![1]
      expect('scope' in payload.criteria[0]!).toBe(false)
      expect(payload.criteria[0]!.mandatory_points).toEqual([
        { id: 'p1', text: 'Перший пункт', scope: 'work' },
        { id: 'p2', text: 'Другий пункт', scope: 'place' },
      ])
    })
  })

  describe('Попередження про ознаку «всієї роботи» біля позначки «В одному місці роботи»', () => {
    it('criterion without points: hidden on work, shown on place with "Кожна", save stays enabled and omits read-only fields', async () => {
      const c1 = makeCriterion({
        id: 'c1',
        text: 'Кожна функція має docstring',
        check_method: 'model_verdict',
        scope: 'work',
        whole_work_sign: 'кожн',
      })
      const savedView: CriteriaView = {
        ...makeReadyView([{ ...c1, scope: 'place', scope_by_author: true }]),
        in_force: {
          layer: 'author',
          criteria: [{ ...c1, scope: 'place', scope_by_author: true }],
        },
      }
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView([c1]))
      vi.mocked(criteriaApi.replace).mockResolvedValue(savedView)
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))

      expect(screen.queryByRole('status')).toBeNull()

      const scopeGroup = screen.getByRole('radiogroup', { name: 'Де видно виконання' })
      fireEvent.click(within(scopeGroup).getByRole('radio', { name: 'В одному місці роботи' }))

      const warning = screen.getByRole('status')
      expect(warning).toHaveTextContent(
        'У тексті критерію є «Кожна». Такі критерії зазвичай стосуються всієї роботи: якщо студент змінить будь-яку її частину, Ментор оцінить критерій заново. Залишити позначку «В одному місці роботи»?',
      )

      const saveBtn = screen.getByRole('button', { name: 'Зберегти перелік' })
      expect(saveBtn).not.toBeDisabled()
      fireEvent.click(saveBtn)

      await waitFor(() => {
        expect(criteriaApi.replace).toHaveBeenCalledTimes(1)
      })
      const payload = vi.mocked(criteriaApi.replace).mock.calls[0]![1]
      expect(payload.criteria[0]!.scope).toBe('place')
      const serialized = JSON.stringify(payload)
      expect(serialized).not.toContain('scope_by_author')
      expect(serialized).not.toContain('whole_work_sign')
    })

    it('mandatory point: shows point sign warning when place selected and hides it when point text is edited', async () => {
      const c1 = makeCriterion({
        id: 'c1',
        check_method: 'mandatory_points',
        whole_work_sign: null,
        mandatory_points: [
          {
            id: 'p1',
            text: 'Кожна функція має docstring',
            scope: 'work',
            whole_work_sign: 'кожн',
          },
        ],
      })
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView([c1]))
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))
      expect(screen.queryByRole('status')).toBeNull()

      const pt1Group = screen.getByRole('radiogroup', { name: 'Де видно виконання 1' })
      fireEvent.click(within(pt1Group).getByRole('radio', { name: 'В одному місці роботи' }))

      const warning = screen.getByRole('status')
      expect(warning).toHaveTextContent(
        'У тексті пункту є «Кожна». Такі пункти зазвичай стосуються всієї роботи: якщо студент змінить будь-яку її частину, Ментор оцінить пункт заново. Залишити позначку «В одному місці роботи»?',
      )

      const pointInput = screen.getByDisplayValue('Кожна функція має docstring')
      fireEvent.change(pointInput, { target: { value: 'Одна функція має docstring' } })

      expect(screen.queryByRole('status')).toBeNull()
    })

    it('old server response without new fields: selecting place shows no warning and behaves normally', async () => {
      const c1 = makeCriterion({
        id: 'c1',
        text: 'Кожна функція має docstring',
        check_method: 'model_verdict',
        scope: 'work',
      })
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView([c1]))
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))
      const scopeGroup = screen.getByRole('radiogroup', { name: 'Де видно виконання' })
      fireEvent.click(within(scopeGroup).getByRole('radio', { name: 'В одному місці роботи' }))

      expect(screen.queryByRole('status')).toBeNull()
      expect(screen.getByRole('button', { name: 'Зберегти перелік' })).not.toBeDisabled()
    })

    it('en interface: shows English point warning with “Each”', async () => {
      await loadPanelLanguage('en')
      const c1 = makeCriterion({
        id: 'c1',
        check_method: 'mandatory_points',
        mandatory_points: [
          {
            id: 'p1',
            text: 'Each function has a docstring',
            scope: 'place',
            whole_work_sign: 'each',
          },
        ],
      })
      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView([c1]))

      const router = createMemoryRouter(
        [{ path: '/task/:documentId/criteria', element: <CriteriaEditorPage /> }],
        { initialEntries: ['/task/doc-1/criteria'] },
      )
      render(
        <LanguageProvider language="en">
          <RouterProvider router={router} />
        </LanguageProvider>,
      )

      fireEvent.click(await screen.findByRole('button', { name: 'Edit the list' }))

      const warning = screen.getByRole('status')
      expect(warning).toHaveTextContent(
        'The point’s text contains “Each”. Points like this usually concern the whole work: if the student changes any part of it, the Mentor reviews the point again. Keep the mark “In one place of the work”?',
      )
    })

    it('post-save view: shows warning for author-marked place point, hides when scope_by_author is absent, and clears after reopen/cancel', async () => {
      const initialPointCriterion = makeCriterion({
        id: 'c1',
        check_method: 'mandatory_points',
        mandatory_points: [
          {
            id: 'p1',
            text: 'Початковий текст пункту',
            scope: 'work',
            whole_work_sign: null,
          },
          {
            id: 'p2',
            text: 'Кожен модуль перевірено',
            scope: 'place',
            scope_by_author: false,
            whole_work_sign: 'кожн',
          },
        ],
      })

      const savedCriterion = makeCriterion({
        id: 'c1',
        check_method: 'mandatory_points',
        mandatory_points: [
          {
            id: 'p1',
            text: 'Кожна функція має docstring',
            scope: 'place',
            scope_by_author: true,
            whole_work_sign: 'кожн',
          },
          {
            id: 'p2',
            text: 'Кожен модуль перевірено',
            scope: 'place',
            whole_work_sign: 'кожн',
          },
        ],
      })

      const savedView: CriteriaView = {
        ...makeReadyView([savedCriterion]),
        in_force: { layer: 'author', criteria: [savedCriterion] },
      }

      vi.mocked(criteriaApi.read).mockResolvedValue(makeReadyView([initialPointCriterion]))
      vi.mocked(criteriaApi.replace).mockResolvedValue(savedView)
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))

      // Change p1 text and scope to place, then save
      const p1Input = screen.getByDisplayValue('Початковий текст пункту')
      fireEvent.change(p1Input, { target: { value: 'Кожна функція має docstring' } })
      const pt1Group = screen.getByRole('radiogroup', { name: 'Де видно виконання 1' })
      fireEvent.click(within(pt1Group).getByRole('radio', { name: 'В одному місці роботи' }))

      fireEvent.click(screen.getByRole('button', { name: 'Зберегти перелік' }))

      // Wait until save finishes and switches back to view mode
      await screen.findByText('Перелік збережено: наступні роботи перевірятимуться за ним.')

      // Post-save view: only p1 (scope_by_author: true) shows warning; p2 (no scope_by_author) does not
      const statuses = screen.getAllByRole('status')
      expect(statuses).toHaveLength(1)
      expect(statuses[0]!).toHaveTextContent(
        'У тексті пункту є «Кожна». Такі пункти зазвичай стосуються всієї роботи: якщо студент змінить будь-яку її частину, Ментор оцінить пункт заново. Залишити позначку «В одному місці роботи»?',
      )

      // Reopen editor and cancel without saving -> post-save warning disappears
      fireEvent.click(screen.getByRole('button', { name: 'Правити перелік' }))
      fireEvent.click(screen.getByRole('button', { name: 'Скасувати' }))

      expect(screen.queryByRole('status')).toBeNull()
    })

    it('post-save view: shows criterion warning on in_force, never on model comparison list, and clears on reload', async () => {
      const modelCrit = makeCriterion({
        id: 'c1',
        text: 'Кожна функція має docstring',
        check_method: 'model_verdict',
        scope: 'place',
        scope_by_author: true,
        whole_work_sign: 'кожн',
      })
      const authorSavedCrit = makeCriterion({
        id: 'c1',
        text: 'Кожна функція має заголовок',
        check_method: 'model_verdict',
        scope: 'place',
        scope_by_author: true,
        whole_work_sign: 'кожн',
      })

      vi.mocked(criteriaApi.read).mockResolvedValue({
        status: 'ready',
        concepts: [],
        in_force: { layer: 'author', criteria: [{ ...authorSavedCrit, text: 'Початковий критерій', scope: 'work' }] },
        model: [modelCrit],
        author: null,
      })
      vi.mocked(criteriaApi.replace).mockResolvedValue({
        status: 'ready',
        concepts: [],
        in_force: { layer: 'author', criteria: [authorSavedCrit] },
        model: [modelCrit],
        author: [authorSavedCrit],
      })
      renderPage()

      fireEvent.click(await screen.findByRole('button', { name: 'Правити перелік' }))
      const textInput = screen.getByDisplayValue('Початковий критерій')
      fireEvent.change(textInput, { target: { value: 'Кожна функція має заголовок' } })
      const scopeGroup = screen.getByRole('radiogroup', { name: 'Де видно виконання' })
      fireEvent.click(within(scopeGroup).getByRole('radio', { name: 'В одному місці роботи' }))

      fireEvent.click(screen.getByRole('button', { name: 'Зберегти перелік' }))
      await screen.findByText('Перелік збережено: наступні роботи перевірятимуться за ним.')

      // Expand comparison model list -> still only 1 warning (on in_force, never on model list)
      fireEvent.click(screen.getByRole('button', { name: 'Показати перелік системи' }))
      const statuses = screen.getAllByRole('status')
      expect(statuses).toHaveLength(1)
      expect(statuses[0]!).toHaveTextContent('У тексті критерію є «Кожна».')
    })
  })
})
