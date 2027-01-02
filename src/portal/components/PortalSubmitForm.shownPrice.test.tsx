import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { PortalSubmitForm } from './PortalSubmitForm'
import { portalApi, PortalApiError } from '../api/portalClient'
import { LanguageProvider } from '../../i18n/LanguageProvider'
import { resetPortalLanguages } from '../languages'
import { resetSubmissionPolicy } from '../submissionPolicy'
import type { PortalReviewEstimate } from '../types'

// The price on screen goes with the work, and the server takes no more than it: a
// price that has grown since is refused (409 ``price_changed``), nothing is taken
// and nothing is lost, and the next press sends the price then on screen.

vi.mock('../api/portalClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/portalClient')>()
  return {
    ...actual,
    portalApi: {
      ...actual.portalApi,
      estimateTask: vi.fn(),
      submitTask: vi.fn(),
      languages: vi.fn(),
      submissionPolicy: vi.fn(),
    },
  }
})

const estimateTask = vi.mocked(portalApi.estimateTask)
const submitTask = vi.mocked(portalApi.submitTask)

const price = (units: number | null, over: Partial<PortalReviewEstimate> = {}) => ({
  price_units: units,
  available_units: 640,
  enough: true,
  missing_units: 0,
  charging_enabled: true,
  basis: 'file' as const,
  paid_by: 'self' as const,
  ...over,
})
const refusal = (status: number, code: string, details?: unknown) =>
  new PortalApiError(status, `portal api ${status}`, { detail: { code, details } })
const grown = (now: number | null, shown = 115, available: number | null = 640) =>
  refusal(409, 'price_changed', {
    price_units: now,
    shown_price_units: shown,
    available_units: available,
  })
const SENT = { submission_id: 's1', status: 'received' as const, duplicate: false }

/** A promise the test settles when it chooses. */
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (err: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const GREW =
  'Поки ви готували роботу, ціна перевірки змінилася: було до 115 юнітів, стало до 122. ' +
  'Роботу ми ще не прийняли й нічого не списали. Якщо нова ціна підходить, здайте, будь ласка, ще раз.'
const FAILED = 'Під час обробки подачі сталася помилка. Спробуйте подати ще раз.'
const CARD = (units: string, available = '640 юнітів') =>
  `Перевірка цього завдання коштує приблизно ${units}. У вас доступно ${available}.`

const settle = () => act(async () => {})
const input = () => screen.getByLabelText(/^(Вибрати файли|Додати ще файл|Вибрати архів)$/)
const choose = async (...names: string[]) => {
  fireEvent.change(input(), { target: { files: names.map((n) => new File([n], n)) } })
  await settle()
}
const send = () => screen.getByRole('button', { name: 'Надіслати на перевірку' })
const press = async () => {
  fireEvent.click(send())
  await settle()
}
const language = () => screen.getByLabelText<HTMLSelectElement>('Мова рецензії')
/** What each press named as the price shown; null — nothing. */
const named = () => submitTask.mock.calls.map(([, body]) => body.get('shown_price_units'))

async function openForm(props: Partial<Parameters<typeof PortalSubmitForm>[0]> = {}) {
  const view = render(
    <PortalSubmitForm
      taskId="task-1"
      taskType="task"
      courseLanguage="ukr"
      attempted={false}
      onSubmitted={vi.fn()}
      {...props}
    />,
  )
  await settle()
  return view
}

beforeEach(() => {
  vi.resetAllMocks()
  resetPortalLanguages()
  resetSubmissionPolicy()
  vi.mocked(portalApi.languages).mockResolvedValue({
    items: [
      { code: 'ukr', name_native: 'українська', name_en: 'Ukrainian' },
      { code: 'eng', name_native: 'English', name_en: 'English' },
    ],
    total: 2,
  })
  vi.mocked(portalApi.submissionPolicy).mockRejectedValue(new Error('no policy'))
  estimateTask.mockResolvedValue(price(115))
  submitTask.mockResolvedValue(SENT)
})

describe('the price goes with the work when it is on screen', () => {
  it.each([
    ['the price of the file', price(115), '115'],
    ['the most it may cost', price(140, { basis: 'ceiling' }), '140'],
    ['a review for nothing', price(0), '0'],
  ])('%s', async (_, estimate, said) => {
    estimateTask.mockResolvedValue(estimate)
    await openForm()
    await choose('main.py')
    await press()
    expect(named()).toEqual([said])
  })

  it.each([
    ['charging is off', price(115, { charging_enabled: false })],
    ['the author pays', price(115, { paid_by: 'author' })],
    ['the server knows no price', price(null)],
  ])('%s: nothing is named', async (_, estimate) => {
    estimateTask.mockResolvedValue(estimate)
    await openForm()
    await choose('main.py')
    await press()
    expect(named()).toEqual([null])
  })

  it('the price could not be counted: nothing is named, not the price of no file either', async () => {
    estimateTask.mockResolvedValueOnce(price(115)).mockRejectedValue(refusal(503, 'x'))
    await openForm()
    await choose('main.py')
    expect(screen.getByText('Точну вартість зараз порахувати не вдалося.')).toBeVisible()
    await press()
    expect(named()).toEqual([null])
  })

  it('the first answer is still on its way: nothing is named', async () => {
    estimateTask.mockReturnValue(new Promise(() => {}))
    await openForm()
    await choose('main.py')
    await press()
    expect(named()).toEqual([null])
  })

  it('the price of this very file and language, not of those before', async () => {
    estimateTask.mockImplementation((_, file, lang) =>
      Promise.resolve(price((file?.name === 'big.py' ? 200 : 100) + (lang === 'eng' ? 7 : 0))),
    )
    submitTask.mockRejectedValue(refusal(503, 'x'))
    await openForm()
    await choose('main.py')
    await press()
    fireEvent.change(language(), { target: { value: 'eng' } })
    await settle()
    await press()
    fireEvent.click(screen.getByRole('button', { name: 'Прибрати main.py' }))
    await choose('big.py')
    await press()
    expect(named()).toEqual(['100', '107', '207'])
  })

  it('the price asked again while the work is on its way does not change what was named', async () => {
    const door = deferred<never>()
    submitTask.mockReturnValueOnce(door.promise)
    const view = await openForm({ settledIds: [] })
    await choose('main.py')
    await press()
    estimateTask.mockResolvedValue(price(122))
    view.rerender(
      <PortalSubmitForm
        taskId="task-1"
        taskType="task"
        courseLanguage="ukr"
        attempted
        settledIds={['earlier']}
        onSubmitted={vi.fn()}
      />,
    )
    await settle()
    await act(async () => door.reject(grown(122)))
    expect(named()).toEqual(['115'])
    expect(screen.getByText(GREW)).toBeVisible()
    await press()
    expect(named()).toEqual(['115', '122'])
  })
})

describe('the price has grown', () => {
  it('says so, shows the new one, keeps the work, and sends the new number next', async () => {
    submitTask.mockRejectedValueOnce(grown(122, 115, 630))
    const onSubmitted = vi.fn()
    const onNotSent = vi.fn()
    await openForm({ onSubmitted, onNotSent })
    await choose('main.py')
    fireEvent.change(screen.getByLabelText('Коментар'), { target: { value: 'Чи добре?' } })
    fireEvent.change(language(), { target: { value: 'eng' } })
    await settle()
    const asked = estimateTask.mock.calls.length
    expect(screen.getByText(CARD('115 юнітів'))).toBeVisible()

    await press()
    expect(screen.getByText(GREW)).toBeVisible()
    expect(screen.getByText(CARD('122 юніти', '630 юнітів'))).toBeVisible()
    expect(screen.getByText('main.py', { selector: 'li span' })).toBeVisible()
    expect(screen.getByLabelText('Коментар')).toHaveValue('Чи добре?')
    expect(language()).toHaveValue('eng')
    expect(onSubmitted).not.toHaveBeenCalled()
    expect(onNotSent).toHaveBeenCalledTimes(1)
    // The server has said the price: it is not asked again, and nothing is sent by itself.
    expect(estimateTask).toHaveBeenCalledTimes(asked)
    expect(submitTask).toHaveBeenCalledTimes(1)

    await press()
    expect(named()).toEqual(['115', '122'])
    const [, again] = submitTask.mock.calls[1]!
    expect([(again.get('file') as File).name, again.get('student_note'), again.get('response_language')])
      .toEqual(['main.py', 'Чи добре?', 'eng'])
    expect(onSubmitted).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(GREW)).toBeNull()
  })

  it('and grows again: the sentence is of the price seen last', async () => {
    submitTask.mockRejectedValueOnce(grown(122)).mockRejectedValueOnce(grown(1300, 122, 6400))
    await openForm()
    await choose('main.py')
    await press()
    await press()
    expect(screen.getByText(/було до 122 юнітів, стало до 1.300\./)).toBeVisible()
    await press()
    expect(named()).toEqual(['115', '122', '1300'])
  })

  it('two presses in a row are one submission, before the refusal and after it', async () => {
    submitTask.mockRejectedValueOnce(grown(122))
    await openForm()
    await choose('main.py')
    const twice = async () => {
      const button = send()
      fireEvent.click(button)
      fireEvent.click(button)
      fireEvent.submit(button.closest('form')!)
      await settle()
    }
    await twice()
    expect(submitTask).toHaveBeenCalledTimes(1)
    await twice()
    expect(submitTask).toHaveBeenCalledTimes(2)
  })

  it('the most it may cost keeps its words', async () => {
    estimateTask.mockResolvedValue(price(115, { basis: 'ceiling' }))
    submitTask.mockRejectedValueOnce(grown(122))
    await openForm()
    await choose('main.py')
    await press()
    expect(screen.getByText(/не більше 122 юніти?\. У вас доступно 640 юнітів/)).toBeVisible()
  })

  it.each([
    ['null', grown(null)],
    ['without its numbers', refusal(409, 'price_changed')],
    ['not a number', grown('122' as unknown as number)],
  ])('the new price is %s: it is asked for, then said', async (_, refused) => {
    submitTask.mockRejectedValueOnce(refused)
    await openForm()
    await choose('main.py')
    const fresh = deferred<PortalReviewEstimate>()
    estimateTask.mockClear().mockReturnValue(fresh.promise)
    await press()
    expect(estimateTask).toHaveBeenCalledTimes(1)
    expect((estimateTask.mock.calls[0]![1] as File).name).toBe('main.py')
    expect(send()).toBeDisabled()
    expect(screen.queryByText(FAILED)).toBeNull()
    await act(async () => fresh.resolve(price(122)))
    expect(screen.getByText(GREW)).toBeVisible()
    expect(screen.getByText(CARD('122 юніти'))).toBeVisible()
    await press()
    expect(named()).toEqual(['115', '122'])
  })

  it('the new price cannot be had: the student is told the work is not taken', async () => {
    submitTask.mockRejectedValueOnce(grown(null))
    await openForm()
    await choose('main.py')
    estimateTask.mockRejectedValue(refusal(503, 'x'))
    await press()
    expect(screen.getByText(FAILED)).toBeVisible()
    expect(screen.getByText('main.py', { selector: 'li span' })).toBeVisible()
    await press()
    expect(named()).toEqual(['115', null])
  })

  it('the price asked for turns out as it was: no word of a change', async () => {
    submitTask.mockRejectedValueOnce(grown(null))
    await openForm()
    await choose('main.py')
    await press()
    expect(screen.getByText(FAILED)).toBeVisible()
    expect(screen.queryByText(/ціна перевірки змінилася/)).toBeNull()
  })

  it('another language chosen meanwhile has its own price, not the refused one', async () => {
    const door = deferred<never>()
    submitTask.mockReturnValueOnce(door.promise)
    estimateTask.mockImplementation((_, __, lang) => Promise.resolve(price(lang === 'eng' ? 90 : 115)))
    await openForm()
    await choose('main.py')
    await press()
    fireEvent.change(language(), { target: { value: 'eng' } })
    await settle()
    await act(async () => door.reject(grown(122)))
    expect(screen.getByText(CARD('90 юнітів'))).toBeVisible()
    expect(screen.queryByText(/ціна перевірки змінилася/)).toBeNull()
    await press()
    expect(named()).toEqual(['115', '90'])
  })

  it('nor is a dearer language chosen meanwhile a price that has grown', async () => {
    const door = deferred<never>()
    submitTask.mockReturnValueOnce(door.promise)
    estimateTask.mockImplementation((_, __, lang) => Promise.resolve(price(lang === 'eng' ? 300 : 115)))
    await openForm()
    await choose('main.py')
    await press()
    fireEvent.change(language(), { target: { value: 'eng' } })
    await settle()
    await act(async () => door.reject(grown(122)))
    expect(screen.getByText(CARD('300 юнітів'))).toBeVisible()
    expect(screen.queryByText(/ціна перевірки змінилася/)).toBeNull()
    // But that the work is not taken is said.
    expect(screen.getByText(FAILED)).toBeVisible()
    await press()
    expect(named()).toEqual(['115', '300'])
  })

  it('nor is the price of another file, chosen for a test meanwhile', async () => {
    const door = deferred<never>()
    submitTask.mockReturnValueOnce(door.promise)
    await openForm({ attempted: undefined })
    const field = screen.getByLabelText('Файл рішення')
    const pick = async (name: string) => {
      fireEvent.change(field, { target: { files: [new File([name], name)] } })
      await settle()
    }
    await pick('main.py')
    fireEvent.submit(field.closest('form')!)
    await settle()
    estimateTask.mockResolvedValue(price(300))
    await pick('other.py')
    await act(async () => door.reject(grown(122)))
    expect(named()).toEqual(['115'])
    expect(screen.getByText(CARD('300 юнітів'))).toBeVisible()
  })

  it.each([
    ['another file', () => choose('other.py')],
    [
      'another language',
      async () => {
        fireEvent.change(language(), { target: { value: 'eng' } })
        await settle()
      },
    ],
  ])('%s takes the sentence away: its price is not a change', async (_, act_) => {
    submitTask.mockRejectedValueOnce(grown(122))
    await openForm()
    await choose('main.py')
    await press()
    expect(screen.getByText(GREW)).toBeVisible()
    estimateTask.mockResolvedValue(price(300))
    await act_()
    expect(screen.queryByText(/ціна перевірки змінилася/)).toBeNull()
  })

  it('the units are short: the panel, as before', async () => {
    submitTask.mockRejectedValueOnce(
      refusal(402, 'insufficient_units', { price_units: 122, available_units: 100, missing_units: 22 }),
    )
    await openForm()
    await choose('main.py')
    await press()
    expect(screen.getByText(/Не вистачає 22 юніт/)).toBeVisible()
    expect(screen.queryByText(/ціна перевірки змінилася/)).toBeNull()
  })

  it('in English', async () => {
    submitTask.mockRejectedValueOnce(grown(122))
    render(
      <LanguageProvider language="en">
        <PortalSubmitForm taskId="task-1" taskType="task" attempted={false} onSubmitted={vi.fn()} />
      </LanguageProvider>,
    )
    await settle()
    fireEvent.change(screen.getByLabelText(/^Choose files$/), {
      target: { files: [new File(['x'], 'main.py')] },
    })
    await settle()
    fireEvent.click(screen.getByRole('button', { name: 'Send for review' }))
    await waitFor(() =>
      expect(
        screen.getByText(
          'While you were preparing your work, the price of the review changed: it was up to 115 units, ' +
            'now it is up to 122. We have not accepted the work yet, and nothing has been deducted. ' +
            'If the new price suits you, please submit again.',
        ),
      ).toBeVisible(),
    )
  })
})

describe('the price read again by itself', () => {
  const LEFT = '900 юнітів'
  const UNKNOWN = 'Точну вартість зараз порахувати не вдалося.'
  const answered = (units: number) => price(units, { available_units: 900 })
  const form = (settledIds: string[]) => (
    <PortalSubmitForm
      taskId="task-1"
      taskType="task"
      courseLanguage="ukr"
      attempted
      settledIds={settledIds}
      onSubmitted={vi.fn()}
    />
  )
  /** The form with a file, its price said, and a list of attempts that may come again. */
  async function openWithList() {
    const view = render(form([]))
    await settle()
    await choose('main.py')
    estimateTask.mockClear()
    const listed = async (...over: string[]) => {
      view.rerender(form(over))
      await settle()
    }
    return { listed }
  }
  const comeBack = () => act(async () => void document.dispatchEvent(new Event('visibilitychange')))

  it('while it is asked for, the one before stands and may be sent', async () => {
    const { listed } = await openWithList()
    const fresh = deferred<PortalReviewEstimate>()
    estimateTask.mockReturnValue(fresh.promise)
    const said = screen.getByText(CARD('115 юнітів'))
    await listed('earlier')
    expect(estimateTask).toHaveBeenCalledTimes(1)
    expect(said).toBeVisible()
    expect(screen.queryByText('Рахуємо орієнтовну вартість…')).toBeNull()
    expect(send()).toBeEnabled()
    await act(async () => fresh.resolve(answered(122)))
    expect(screen.getByText(CARD('122 юніти', LEFT))).toBeVisible()
  })

  it.each([
    ['the server failed', () => refusal(503, 'x')],
    ['too many requests', () => refusal(429, 'x')],
    ['there was no network', () => new TypeError('Failed to fetch')],
    ['the session is over', () => refusal(401, 'x')],
  ])('%s: the one before stands and is sent', async (_, err) => {
    const { listed } = await openWithList()
    estimateTask.mockRejectedValue(err())
    await listed('earlier')
    expect(estimateTask).toHaveBeenCalledTimes(1)
    expect(screen.getByText(CARD('115 юнітів'))).toBeVisible()
    expect(screen.queryByText(UNKNOWN)).toBeNull()
    await press()
    expect(named()).toEqual(['115'])
  })

  it.each<[string, (listed: (...over: string[]) => Promise<void>) => Promise<unknown>]>([
    ['the next list', (listed) => listed('earlier')],
    ['the tab in view again', comeBack],
  ])('not had: asked for again with %s, until it is had', async (_, next) => {
    const { listed } = await openWithList()
    const clock = vi.spyOn(Date, 'now')
    const started = Date.now()
    clock.mockImplementation(() => started)
    estimateTask.mockRejectedValue(refusal(503, 'x'))
    await listed('earlier')
    await next(listed)
    expect(estimateTask).toHaveBeenCalledTimes(2)
    expect(screen.getByText(CARD('115 юнітів'))).toBeVisible()
    estimateTask.mockResolvedValue(answered(122))
    // The file goes with every request: not at once after two in a row.
    await next(listed)
    expect(estimateTask).toHaveBeenCalledTimes(2)
    clock.mockImplementation(() => started + 20_000)
    await next(listed)
    expect(estimateTask).toHaveBeenCalledTimes(3)
    expect(screen.getByText(CARD('122 юніти', LEFT))).toBeVisible()
    await next(listed)
    expect(estimateTask).toHaveBeenCalledTimes(3)
    clock.mockRestore()
  })

  it.each([401, 404])('the server will not say it, %i: not asked for again', async (status) => {
    const { listed } = await openWithList()
    estimateTask.mockRejectedValue(refusal(status, 'x'))
    await listed('earlier')
    await listed('earlier')
    await comeBack()
    expect(estimateTask).toHaveBeenCalledTimes(1)
    expect(screen.getByText(CARD('115 юнітів'))).toBeVisible()
  })

  it('had: neither the next list nor the tab in view again asks for it', async () => {
    const { listed } = await openWithList()
    await listed('earlier')
    await listed('earlier')
    await comeBack()
    expect(estimateTask).toHaveBeenCalledTimes(1)
  })

  it('the price of a file chosen could not be had: it is asked for again, the line stands', async () => {
    const { listed } = await openWithList()
    estimateTask.mockRejectedValue(refusal(503, 'x'))
    fireEvent.click(screen.getByRole('button', { name: 'Прибрати main.py' }))
    await choose('other.py')
    expect(screen.getByText(UNKNOWN)).toBeVisible()
    const fresh = deferred<PortalReviewEstimate>()
    estimateTask.mockClear().mockReturnValue(fresh.promise)
    await listed()
    expect((estimateTask.mock.calls[0]![1] as File).name).toBe('other.py')
    expect(screen.getByText(UNKNOWN)).toBeVisible()
    await act(async () => fresh.resolve(answered(122)))
    expect(screen.queryByText(UNKNOWN)).toBeNull()
    expect(screen.getByText(CARD('122 юніти', LEFT))).toBeVisible()
  })

  it('in place of the first price of a file, and not had: the button does not wait for ever', async () => {
    const { listed } = await openWithList()
    fireEvent.click(screen.getByRole('button', { name: 'Прибрати main.py' }))
    await settle()
    estimateTask.mockReturnValueOnce(new Promise(() => {})).mockRejectedValue(refusal(503, 'x'))
    await choose('other.py')
    expect(send()).toBeDisabled()
    await listed('earlier')
    expect(screen.getByText(UNKNOWN)).toBeVisible()
    expect(send()).toBeEnabled()
  })

  it('the server takes no such file by now: its words, as before', async () => {
    const { listed } = await openWithList()
    estimateTask.mockRejectedValue(refusal(422, 'ARCHIVE_ONLY'))
    await listed('earlier')
    expect(screen.queryByText(CARD('115 юнітів'))).toBeNull()
    expect(screen.getByText(/^Це завдання очікує архів проєкту/)).toBeVisible()
  })

  it('the units are short by now: the panel, as before', async () => {
    const { listed } = await openWithList()
    estimateTask.mockResolvedValue(
      price(115, { available_units: 100, enough: false, missing_units: 15 }),
    )
    await listed('earlier')
    expect(screen.getByText(/Не вистачає 15 юніт/)).toBeVisible()
  })

  describe('after the word that the price has grown', () => {
    const grow = async () => {
      const { listed } = await openWithList()
      submitTask.mockRejectedValueOnce(grown(122))
      await press()
      const words = screen.getByText(GREW)
      return { listed, words }
    }

    it('the same number: the word stays, all along', async () => {
      const { listed, words } = await grow()
      const fresh = deferred<PortalReviewEstimate>()
      estimateTask.mockReturnValue(fresh.promise)
      await listed('earlier')
      expect(estimateTask).toHaveBeenCalledTimes(1)
      expect(words).toBeVisible()
      await act(async () => fresh.resolve(answered(122)))
      expect(screen.getByText(CARD('122 юніти', LEFT))).toBeVisible()
      expect(words).toBeVisible()
      expect(words).toHaveTextContent(GREW)
    })

    it('not had: the word stays', async () => {
      const { listed, words } = await grow()
      estimateTask.mockRejectedValue(refusal(503, 'x'))
      await listed('earlier')
      expect(words).toBeVisible()
      await press()
      expect(named()).toEqual(['115', '122'])
    })

    it('another number: the word is of it', async () => {
      const { listed } = await grow()
      estimateTask.mockResolvedValue(answered(130))
      await listed('earlier')
      expect(screen.getByText(/було до 115 юнітів, стало до 130\./)).toBeVisible()
    })

    it('the refusal comes while it is asked for, and then an answer from before the price grew: the new one stands', async () => {
      const { listed } = await openWithList()
      const door = deferred<never>()
      submitTask.mockReturnValueOnce(door.promise)
      await press()
      const old = deferred<PortalReviewEstimate>()
      estimateTask.mockReturnValueOnce(old.promise)
      await listed('earlier')
      await act(async () => door.reject(grown(122)))
      await act(async () => old.resolve(answered(115)))
      expect(screen.getByText(GREW)).toBeVisible()
      await press()
      expect(named()).toEqual(['115', '122'])
    })

    it.each([
      ['had', () => Promise.resolve(answered(122))],
      ['not had', () => Promise.reject(refusal(503, 'x'))],
      ['still on its way', () => new Promise<never>(() => {})],
    ])('the refusal comes while it is asked for, and then it is %s: the new price is said', async (_, then) => {
      const { listed } = await openWithList()
      const door = deferred<never>()
      submitTask.mockReturnValueOnce(door.promise)
      await press()
      const fresh = deferred<PortalReviewEstimate>()
      estimateTask.mockReturnValueOnce(fresh.promise)
      await listed('earlier')
      await act(async () => door.reject(grown(122)))
      expect(screen.getByText(GREW)).toBeVisible()
      await act(async () => void then().then(fresh.resolve, fresh.reject))
      expect(screen.getByText(GREW)).toBeVisible()
      await press()
      expect(named()).toEqual(['115', '122'])
    })
  })

  it('the press names the price on screen, be a new one asked for or come that instant', async () => {
    const { listed } = await openWithList()
    submitTask.mockRejectedValue(refusal(503, 'x'))
    const fresh = deferred<PortalReviewEstimate>()
    estimateTask.mockReturnValue(fresh.promise)
    await listed('earlier')
    await press()
    expect(named()).toEqual(['115'])
    let onScreen: HTMLElement | null = null
    await act(async () => {
      fresh.resolve(answered(122))
      // The answer has reached the form; the page is not drawn yet.
      await fresh.promise
      await Promise.resolve()
      onScreen = screen.queryByText(CARD('115 юнітів'))
      fireEvent.click(send())
    })
    expect(onScreen).not.toBeNull()
    expect(named()).toEqual(['115', '115'])
    expect(screen.getByText(CARD('122 юніти', LEFT))).toBeVisible()
    await press()
    expect(named()).toEqual(['115', '115', '122'])
  })

  it('the price that comes while the work is on its way: what was named is what the word compares', async () => {
    const { listed } = await openWithList()
    const door = deferred<never>()
    submitTask.mockReturnValueOnce(door.promise)
    await press()
    estimateTask.mockResolvedValue(answered(130))
    await listed('earlier')
    await act(async () => door.reject(grown(130, 115, null)))
    expect(named()).toEqual(['115'])
    expect(screen.getByText(CARD('130 юнітів', LEFT))).toBeVisible()
    expect(screen.getByText(/було до 115 юнітів, стало до 130\./)).toBeVisible()
  })
})
