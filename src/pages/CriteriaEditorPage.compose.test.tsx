import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { CriteriaEditorPage } from './CriteriaEditorPage'
import { documentsApi } from '../api/documents'
import { criteriaApi } from '../api/criteria'
import { ApiError } from '../api/client'
import type {
  AuthoredDocumentResponse,
  CriteriaView,
  Criterion,
} from '../types/api'

vi.mock('../api/documents', () => ({ documentsApi: { get: vi.fn() } }))

vi.mock('../api/criteria', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/criteria')>()
  return {
    ...actual,
    criteriaApi: {
      read: vi.fn(),
      compose: vi.fn(),
      keep: vi.fn(),
      replace: vi.fn(),
      reset: vi.fn(),
    },
  }
})

const TEXT = {
  none: 'Критеріїв цього завдання ще немає. Складіть їх, будь ласка, до того, як студенти почнуть здавати роботи, — потім критерії можна поправити.',
  noneClosed:
    'Критеріїв цього завдання ще немає, тож студенти поки не можуть здавати роботи. Коли завдання готове, складіть, будь ласка, критерії — потім їх можна поправити.',
  changed:
    'Ви змінили текст завдання, тож критерії варто оновити. Якщо зміна дрібна, можна лишити ті самі.',
  changedClosed:
    'Ви змінили текст завдання, тож критерії треба оновити. Доти студенти не можуть здавати роботи. Якщо зміна дрібна, можна лишити ті самі критерії.',
  inputChanged:
    'Після складання критеріїв змінилися методичка або опис розділу. Роботи поки що перевіряються за попередніми критеріями.',
  guideCut:
    'Методичка довша за 30 000 знаків, тож Ментор читає лише її початок. Найважливіше поставте, будь ласка, на початок.',
  composing:
    'Складаємо критерії. Зазвичай це 2–3 хвилини; сторінку можна закрити.',
  unavailable:
    'Скласти критерії не вдалося: сервіс тимчасово недоступний. Спробуйте, будь ласка, ще раз трохи згодом.',
  failed:
    'Скласти критерії не вдалося, і повтор тут не допоможе. Напишіть нам, будь ласка, — розберемося.',
  notProcessed:
    'Завдання ще не оброблено, тож скласти критерії поки не можна. Зазирніть, будь ласка, трохи згодом. Якщо обробка завершилася з помилкою, запустіть її ще раз.',
  unknown:
    'Переліку критеріїв зараз немає. Оновіть сторінку; якщо стан не зміниться — зверніться до адміністратора системи.',
  review: 'Готові критерії можна буде переглянути й поправити.',
  cost: (n: number) =>
    `За складання спишуться юніти з вашого пакета: справжня вартість, але не більше ніж ${n}.`,
  reviewed: (n: number) =>
    `За цими критеріями вже перевірено робіт: ${n}. У студентів, які здадуть ще раз, зауваження почнуться спочатку.`,
  authorEdit:
    "Зараз діють критерії з вашими правками. Нові з'являться поруч; щоб вони почали діяти, скиньте, будь ласка, свої правки.",
  priceFailed: 'Орієнтовну вартість зараз порахувати не вдалося.',
  taskNotReady:
    'Завдання ще обробляється або його прибрано з курсу. Дочекайтеся кінця обробки й оновіть сторінку.',
}

const COMPOSE = 'Скласти критерії'
const AGAIN = 'Скласти заново'
const KEEP = 'Лишити ті самі · безкоштовно'
const priced = (action: string, n: number) => `${action} · до ${n} юнітів`

const criterion: Criterion = {
  id: 'c1',
  text: 'Реалізувати двійковий пошук',
  evidence: 'Функція повертає індекс',
  weight: 'must',
  check_method: 'model_verdict',
  soft_descent: false,
  concepts: [],
  mandatory_points: [],
  must_by_author: null,
}

const doc = {
  id: 'doc-1',
  course_node_id: 'node-1',
  course_root_id: 'root-1',
  source_type: 'text',
  task_type: 'task',
  title: 'Двійковий пошук',
  filename: 'task.md',
  source_url: 's3://bucket/task.md',
} as AuthoredDocumentResponse

/** A view without criteria, with the price the server names. */
function empty(overrides: Partial<CriteriaView> = {}): CriteriaView {
  return {
    status: 'awaiting_first_submission',
    charging_enabled: true,
    compose_price_units: 38,
    ...overrides,
  }
}

function ready(overrides: Partial<CriteriaView> = {}): CriteriaView {
  return {
    status: 'ready',
    model: [criterion],
    in_force: { layer: 'model', criteria: [criterion] },
    charging_enabled: true,
    compose_price_units: 38,
    ...overrides,
  }
}

function refusal(status: number, code: string, details: unknown = '') {
  return new ApiError(status, `API error ${status}`, {
    detail: { code, details },
  })
}

function serve(view: CriteriaView) {
  vi.mocked(criteriaApi.read).mockResolvedValue(view)
}

async function renderPage() {
  const router = createMemoryRouter(
    [{ path: '/task/:documentId/criteria', element: <CriteriaEditorPage /> }],
    { initialEntries: ['/task/doc-1/criteria'] },
  )
  const view = render(<RouterProvider router={router} />)
  await flush()
  return { ...view, router }
}

/** Let the resolved requests reach the screen (works with fake timers too). */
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

const button = (name: string) => screen.getByRole('button', { name })
const queryButton = (name: string | RegExp) =>
  screen.queryByRole('button', { name })
const dialog = () => screen.getByRole('dialog')

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(documentsApi.get).mockResolvedValue(doc)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('criteria page — states', () => {
  it.each<[string, Partial<CriteriaView>, string, string]>([
    ['awaiting, open', {}, TEXT.none, COMPOSE],
    ['awaiting, closed', { submissions_closed: true }, TEXT.noneClosed, COMPOSE],
    [
      'not attempted',
      { status: 'not_composed', reason_code: 'not_attempted' },
      TEXT.none,
      COMPOSE,
    ],
    ['changed text', { previous_criteria: true }, TEXT.changed, AGAIN],
    [
      'changed text, closed',
      {
        status: 'not_composed',
        reason_code: 'not_attempted',
        previous_criteria: true,
        submissions_closed: true,
      },
      TEXT.changedClosed,
      AGAIN,
    ],
    [
      'models unavailable',
      { status: 'not_composed', reason_code: 'models_unavailable' },
      TEXT.unavailable,
      COMPOSE,
    ],
  ])('%s: the text and the priced button', async (_, fields, text, action) => {
    serve(empty(fields))
    await renderPage()

    expect(screen.getByText(text)).toBeInTheDocument()
    expect(button(priced(action, 38))).toBeInTheDocument()
    expect(queryButton(KEEP) !== null).toBe(fields.previous_criteria === true)
  })

  it('composing: the text and «Оновити», nothing to start and nothing to keep', async () => {
    serve(empty({ status: 'composing', previous_criteria: true }))
    await renderPage()

    expect(screen.getByText(TEXT.composing)).toBeInTheDocument()
    expect(button('Оновити')).toBeInTheDocument()
    expect(queryButton(/Скласти/)).toBeNull()
    expect(queryButton(KEEP)).toBeNull()
  })

  it.each(['limit_reached', 'composition_error'] as const)(
    '%s: write to us, no compose button',
    async (reason) => {
      serve(empty({ status: 'not_composed', reason_code: reason }))
      await renderPage()

      expect(screen.getByText(TEXT.failed)).toBeInTheDocument()
      expect(
        screen.getByRole('link', { name: /Написати адміністраторові/ }),
      ).toBeInTheDocument()
      expect(queryButton(/Скласти/)).toBeNull()
    },
  )

  it.each(['models_unavailable', 'limit_reached'] as const)(
    '%s with the previous criteria: keeping them is still offered',
    async (reason) => {
      serve(
        empty({
          status: 'not_composed',
          reason_code: reason,
          previous_criteria: true,
        }),
      )
      await renderPage()

      expect(button(KEEP)).toBeInTheDocument()
    },
  )

  it('task not processed: the text and the way back', async () => {
    serve(empty({ status: 'not_composed', reason_code: 'task_not_processed' }))
    await renderPage()

    expect(screen.getByText(TEXT.notProcessed)).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'До курсу' }).length).toBe(2)
    expect(queryButton(/Скласти/)).toBeNull()
  })

  it('composing again: the text above the list, which stays', async () => {
    serve(ready({ composing_again: true, input_changed: true }))
    await renderPage()

    expect(screen.getByText(TEXT.composing)).toBeInTheDocument()
    expect(screen.getByText(criterion.text)).toBeInTheDocument()
    expect(screen.queryByText(TEXT.inputChanged)).toBeNull()
    expect(queryButton(/Скласти/)).toBeNull()
  })

  it('composing again failed for a while: the reason and «Скласти заново»', async () => {
    serve(
      ready({ again_reason_code: 'models_unavailable', input_changed: true }),
    )
    await renderPage()

    expect(screen.getByText(TEXT.unavailable)).toBeInTheDocument()
    expect(button(priced(AGAIN, 38))).toBeInTheDocument()
    expect(screen.queryByText(TEXT.inputChanged)).toBeNull()
    expect(screen.getByText(criterion.text)).toBeInTheDocument()
  })

  it.each(['limit_reached', 'composition_error'])(
    'composing again failed for good (%s): write to us, no button',
    async (reason) => {
      serve(ready({ again_reason_code: reason, input_changed: true }))
      await renderPage()

      expect(screen.getByText(TEXT.failed)).toBeInTheDocument()
      expect(
        screen.getByRole('link', { name: /Написати адміністраторові/ }),
      ).toBeInTheDocument()
      expect(queryButton(/Скласти/)).toBeNull()
    },
  )

  it('composing again failed for a reason unknown here: write to us, the list stays', async () => {
    serve(
      ready({
        again_reason_code: 'new_reason' as CriteriaView['again_reason_code'],
        input_changed: true,
      }),
    )
    await renderPage()

    expect(screen.getByText(TEXT.failed)).toBeInTheDocument()
    expect(screen.queryByText(TEXT.unknown)).toBeNull()
    expect(screen.getByText(criterion.text)).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: /Написати адміністраторові/ }),
    ).toBeInTheDocument()
    expect(queryButton(/Скласти/)).toBeNull()
  })

  it('the guide or the description changed: the text and «Скласти заново»', async () => {
    serve(ready({ input_changed: true }))
    await renderPage()

    expect(screen.getByText(TEXT.inputChanged)).toBeInTheDocument()
    expect(button(priced(AGAIN, 38))).toBeInTheDocument()
  })

  it('a ready list with nothing changed offers no composing', async () => {
    serve(ready({ input_changed: false }))
    await renderPage()

    expect(screen.getByText(criterion.text)).toBeInTheDocument()
    expect(queryButton(/Скласти/)).toBeNull()
    expect(queryButton(KEEP)).toBeNull()
  })

  it.each([
    ['without criteria', empty({ author_guide_cut: true })],
    ['with a list', ready({ author_guide_cut: true })],
    ['while composing', empty({ status: 'composing', author_guide_cut: true })],
  ])('a long guide is told of %s', async (_, view) => {
    serve(view)
    await renderPage()

    expect(screen.getByText(TEXT.guideCut)).toBeInTheDocument()
  })

  it('an unknown reason reads as the known fallback', async () => {
    serve(
      empty({
        status: 'not_composed',
        reason_code: 'new_reason' as CriteriaView['reason_code'],
      }),
    )
    await renderPage()

    expect(screen.getByText(TEXT.unknown)).toBeInTheDocument()
  })

  it('an answer without the new fields reads as before them: no price, nothing lost', async () => {
    serve({ status: 'awaiting_first_submission' })
    await renderPage()

    expect(screen.getByText(TEXT.none)).toBeInTheDocument()
    await press(button(COMPOSE))
    expect(within(dialog()).getByText(TEXT.review)).toBeInTheDocument()
    expect(dialog().textContent).not.toMatch(/\d/)
    expect(within(dialog()).getByRole('button', { name: COMPOSE })).toBeEnabled()
  })

  it('a ready answer without the new fields shows the list alone', async () => {
    serve({
      status: 'ready',
      in_force: { layer: 'model', criteria: [criterion] },
    })
    await renderPage()

    expect(screen.getByText(criterion.text)).toBeInTheDocument()
    expect(queryButton(/Скласти/)).toBeNull()
  })
})

describe('criteria page — the price', () => {
  it('one number on the button, in the window and in the request', async () => {
    serve(empty({ reviewed_submissions: 0 }))
    vi.mocked(criteriaApi.compose).mockResolvedValue(
      empty({ status: 'composing' }),
    )
    await renderPage()

    await press(button(priced(COMPOSE, 38)))
    expect(
      screen.getByRole('dialog', { name: COMPOSE }),
    ).toBeInTheDocument()
    expect(dialog()).toHaveTextContent(TEXT.cost(38))
    expect(dialog()).toHaveTextContent(TEXT.review)
    expect(criteriaApi.compose).not.toHaveBeenCalled()

    await press(
      within(dialog()).getByRole('button', { name: priced(COMPOSE, 38) }),
    )
    expect(criteriaApi.compose).toHaveBeenCalledExactlyOnceWith('doc-1', {
      again: false,
      shownPriceUnits: 38,
    })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText(TEXT.composing)).toBeInTheDocument()
  })

  it.each([
    [1, 'юніта'],
    [2, 'юнітів'],
    [21, 'юніта'],
    [25, 'юнітів'],
  ])('after «до» %i takes «%s»', async (n, word) => {
    serve(empty({ compose_price_units: n }))
    await renderPage()

    expect(button(`${COMPOSE} · до ${n} ${word}`)).toBeInTheDocument()
  })

  it('composing a ready list again says so to the server', async () => {
    serve(ready({ input_changed: true }))
    vi.mocked(criteriaApi.compose).mockResolvedValue(
      ready({ composing_again: true }),
    )
    await renderPage()

    await press(button(priced(AGAIN, 38)))
    await press(
      within(dialog()).getByRole('button', { name: priced(AGAIN, 38) }),
    )

    expect(criteriaApi.compose).toHaveBeenCalledExactlyOnceWith('doc-1', {
      again: true,
      shownPriceUnits: 38,
    })
    expect(screen.getByText(TEXT.composing)).toBeInTheDocument()
    expect(screen.getByText(criterion.text)).toBeInTheDocument()
  })

  it('«Скласти заново» of a changed text is not «again» for the server', async () => {
    serve(empty({ previous_criteria: true }))
    vi.mocked(criteriaApi.compose).mockResolvedValue(
      empty({ status: 'composing' }),
    )
    await renderPage()

    await press(button(priced(AGAIN, 38)))
    await press(
      within(dialog()).getByRole('button', { name: priced(AGAIN, 38) }),
    )

    expect(criteriaApi.compose).toHaveBeenCalledExactlyOnceWith('doc-1', {
      again: false,
      shownPriceUnits: 38,
    })
  })

  it('a ready list: the window tells of the reviewed work and of the edit', async () => {
    serve(
      ready({
        input_changed: true,
        reviewed_submissions: 4,
        in_force: { layer: 'author', criteria: [criterion] },
      }),
    )
    await renderPage()

    await press(button(priced(AGAIN, 38)))

    expect(dialog()).toHaveTextContent(TEXT.reviewed(4))
    expect(dialog()).toHaveTextContent(TEXT.authorEdit)
  })

  it('no reviewed work and no edit: the window says neither', async () => {
    serve(ready({ input_changed: true, reviewed_submissions: 0 }))
    await renderPage()

    await press(button(priced(AGAIN, 38)))

    expect(dialog()).not.toHaveTextContent('перевірено робіт')
    expect(dialog()).not.toHaveTextContent('з вашими правками')
  })

  it('charging off: no number anywhere and none sent', async () => {
    serve(empty({ charging_enabled: false }))
    vi.mocked(criteriaApi.compose).mockResolvedValue(
      empty({ status: 'composing' }),
    )
    await renderPage()

    await press(button(COMPOSE))
    expect(dialog()).toHaveTextContent(TEXT.review)
    expect(dialog().textContent).not.toMatch(/\d|юніт/)
    await press(within(dialog()).getByRole('button', { name: COMPOSE }))

    expect(criteriaApi.compose).toHaveBeenCalledExactlyOnceWith('doc-1', {
      again: false,
      shownPriceUnits: undefined,
    })
  })

  it('no price from the server: no compose button, «Оновити» reads again', async () => {
    serve(empty({ compose_price_units: null, previous_criteria: true }))
    await renderPage()

    expect(screen.getByText(TEXT.priceFailed)).toBeInTheDocument()
    expect(queryButton(/Скласти/)).toBeNull()
    expect(button(KEEP)).toBeInTheDocument()

    serve(empty())
    await press(button('Оновити'))
    expect(button(priced(COMPOSE, 38))).toBeInTheDocument()
  })

  it('two presses send one request', async () => {
    serve(empty())
    vi.mocked(criteriaApi.compose).mockReturnValue(new Promise(() => {}))
    await renderPage()

    await press(button(priced(COMPOSE, 38)))
    const confirm = within(dialog()).getByRole('button', {
      name: priced(COMPOSE, 38),
    })
    // Both presses land before the screen can disable the button.
    act(() => {
      confirm.click()
      confirm.click()
    })

    expect(criteriaApi.compose).toHaveBeenCalledTimes(1)
  })
})

describe('criteria page — refusals', () => {
  async function composeAndFail(error: unknown) {
    vi.mocked(criteriaApi.compose).mockRejectedValueOnce(error)
    await press(button(priced(COMPOSE, 38)))
    await press(
      within(dialog()).getByRole('button', { name: priced(COMPOSE, 38) }),
    )
  }

  it('402: the numbers, the way to buy, and nothing marked as composing', async () => {
    serve(empty())
    await renderPage()

    await composeAndFail(
      refusal(402, 'insufficient_units', {
        price_units: 38,
        available_units: 10,
        missing_units: 28,
      }),
    )

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Юнітів не вистачає: потрібно до 38, а доступно 10. Ми ще нічого не запускали й не списували.',
    )
    expect(
      screen.getByRole('link', { name: 'Купити юніти' }),
    ).toHaveAttribute('href', '/billing')
    expect(screen.queryByText(TEXT.composing)).toBeNull()
    expect(button(priced(COMPOSE, 38))).toBeEnabled()
  })

  it('402 without the numbers still says it is the units, and how to buy', async () => {
    serve(empty())
    await renderPage()

    await composeAndFail(refusal(402, 'insufficient_units', ''))

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Юнітів не вистачає. Ми ще нічого не запускали й не списували.',
    )
    expect(
      screen.getByRole('link', { name: 'Купити юніти' }),
    ).toHaveAttribute('href', '/billing')
    expect(screen.queryByText(/Спробуйте ще раз/)).toBeNull()
  })

  it('409 price_changed: the window stays with the new price, which the next press sends', async () => {
    serve(empty())
    await renderPage()

    await composeAndFail(
      refusal(409, 'price_changed', {
        price_units: 52,
        shown_price_units: 38,
        available_units: 100,
      }),
    )

    expect(dialog()).toHaveTextContent(
      'Ціна складання змінилася: було до 38 юнітів, стало до 52. Ми ще нічого не запускали й не списували. Якщо нова ціна підходить, натисніть, будь ласка, ще раз.',
    )
    expect(dialog()).toHaveTextContent(TEXT.cost(52))
    expect(criteriaApi.compose).toHaveBeenCalledTimes(1)

    vi.mocked(criteriaApi.compose).mockResolvedValue(
      empty({ status: 'composing' }),
    )
    await press(
      within(dialog()).getByRole('button', { name: priced(COMPOSE, 52) }),
    )
    expect(criteriaApi.compose).toHaveBeenLastCalledWith('doc-1', {
      again: false,
      shownPriceUnits: 52,
    })
  })

  it('409 price_changed without a price: the state is read again', async () => {
    serve(empty())
    await renderPage()
    serve(empty({ compose_price_units: null }))

    await composeAndFail(
      refusal(409, 'price_changed', {
        price_units: null,
        shown_price_units: 38,
        available_units: 100,
      }),
    )

    expect(criteriaApi.read).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText(TEXT.priceFailed)).toBeInTheDocument()
  })

  it('409 price_changed without a price, then read with one: the window shows it', async () => {
    serve(empty())
    await renderPage()
    serve(empty({ compose_price_units: 45 }))

    await composeAndFail(
      refusal(409, 'price_changed', {
        price_units: null,
        shown_price_units: 38,
        available_units: 100,
      }),
    )

    expect(dialog()).toHaveTextContent('було до 38 юнітів, стало до 45')
    expect(criteriaApi.compose).toHaveBeenCalledTimes(1)
  })

  it('409 GENERATION_IN_PROGRESS, not composing: the task is not ready', async () => {
    serve(empty())
    await renderPage()

    await composeAndFail(refusal(409, 'GENERATION_IN_PROGRESS'))

    expect(criteriaApi.read).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('alert')).toHaveTextContent(TEXT.taskNotReady)
  })

  it('«Оновити» in a refusal takes the refusal away', async () => {
    serve(empty())
    await renderPage()
    await composeAndFail(refusal(409, 'GENERATION_IN_PROGRESS'))

    await press(button('Оновити'))

    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('409 GENERATION_IN_PROGRESS, composing: the state says it', async () => {
    serve(empty())
    await renderPage()
    serve(empty({ status: 'composing' }))

    await composeAndFail(refusal(409, 'GENERATION_IN_PROGRESS'))

    expect(screen.getByText(TEXT.composing)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('a server failure: the known words and the way to write to us', async () => {
    serve(empty())
    await renderPage()

    await composeAndFail(new ApiError(500, 'API error 500'))

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Не вдалося виконати дію. Спробуйте ще раз; якщо повториться, напишіть нам.',
    )
    expect(
      screen.getByRole('link', { name: /Написати адміністраторові/ }),
    ).toBeInTheDocument()
  })
})

describe('criteria page — another task in the same tab', () => {
  it('takes no window from the task before it: nothing to send by mistake', async () => {
    serve(empty())
    const { router } = await renderPage()
    await press(button(priced(COMPOSE, 38)))

    await act(async () => {
      await router.navigate('/task/doc-2/criteria')
    })
    await flush()

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(criteriaApi.read).toHaveBeenLastCalledWith('doc-2')
    expect(criteriaApi.compose).not.toHaveBeenCalled()
  })
})

describe('criteria page — keeping the same', () => {
  it('keeps without a window or a paid request, and says it is saved', async () => {
    serve(empty({ previous_criteria: true }))
    vi.mocked(criteriaApi.keep).mockResolvedValue(ready())
    await renderPage()

    await press(button(KEEP))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(criteriaApi.keep).toHaveBeenCalledExactlyOnceWith('doc-1')
    expect(criteriaApi.compose).not.toHaveBeenCalled()
    expect(
      screen.getByText(
        'Перелік збережено: наступні роботи перевірятимуться за ним.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByText(criterion.text)).toBeInTheDocument()
  })

  it('says how many waiting works were sent to review', async () => {
    serve(empty({ previous_criteria: true }))
    vi.mocked(criteriaApi.keep).mockResolvedValue(
      ready({ waiting_submissions: 2 }),
    )
    await renderPage()

    await press(button(KEEP))

    expect(screen.getByText(/передано на перевірку: 2 роботи/)).toBeInTheDocument()
  })

  it('two presses send one request', async () => {
    serve(empty({ previous_criteria: true }))
    vi.mocked(criteriaApi.keep).mockReturnValue(new Promise(() => {}))
    await renderPage()

    const keep = button(KEEP)
    act(() => {
      keep.click()
      keep.click()
    })

    expect(criteriaApi.keep).toHaveBeenCalledTimes(1)
  })

  it('nothing to keep any more: the state is read again', async () => {
    serve(empty({ previous_criteria: true }))
    vi.mocked(criteriaApi.keep).mockRejectedValue(
      refusal(422, 'NOTHING_TO_KEEP'),
    )
    await renderPage()
    serve(empty())

    await press(button(KEEP))

    expect(criteriaApi.read).toHaveBeenCalledTimes(2)
    expect(queryButton(KEEP)).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('a failure is told', async () => {
    serve(empty({ previous_criteria: true }))
    vi.mocked(criteriaApi.keep).mockRejectedValue(new ApiError(500, 'boom'))
    await renderPage()

    await press(button(KEEP))

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Не вдалося виконати дію.',
    )
    expect(button(KEEP)).toBeEnabled()
  })
})

describe('criteria page — reading while composing', () => {
  it('reads every 10 s while composing again, and stops when done', async () => {
    vi.useFakeTimers()
    serve(ready({ composing_again: true }))
    await renderPage()

    await advance(10000)
    expect(criteriaApi.read).toHaveBeenCalledTimes(2)

    serve(ready())
    await advance(10000)
    expect(criteriaApi.read).toHaveBeenCalledTimes(3)
    expect(screen.queryByText(TEXT.composing)).toBeNull()

    await advance(30000)
    expect(criteriaApi.read).toHaveBeenCalledTimes(3)
  })

  it('an edit is left alone: no reading, no notices, and a late answer is dropped', async () => {
    vi.useFakeTimers()
    serve(ready({ composing_again: true, author_guide_cut: true }))
    await renderPage()

    // A read is on its way when the edit starts.
    let answer!: (view: CriteriaView) => void
    vi.mocked(criteriaApi.read).mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve
      }),
    )
    await advance(10000)
    expect(criteriaApi.read).toHaveBeenCalledTimes(2)

    await press(button('Правити перелік'))
    expect(screen.queryByText(TEXT.composing)).toBeNull()
    expect(screen.queryByText(TEXT.guideCut)).toBeNull()
    const field = screen.getByDisplayValue(criterion.text)
    fireEvent.change(field, { target: { value: 'Мій незбережений текст' } })

    await act(async () => {
      answer(empty({ previous_criteria: true }))
    })
    await advance(30000)

    expect(criteriaApi.read).toHaveBeenCalledTimes(2)
    expect(
      screen.getByDisplayValue('Мій незбережений текст'),
    ).toBeInTheDocument()
  })

  it('leaving the edit reads the state again', async () => {
    serve(ready())
    await renderPage()
    await press(button('Правити перелік'))
    serve(ready({ input_changed: true }))

    await press(button('Скасувати'))

    expect(criteriaApi.read).toHaveBeenCalledTimes(2)
    expect(screen.getByText(TEXT.inputChanged)).toBeInTheDocument()
  })
})
