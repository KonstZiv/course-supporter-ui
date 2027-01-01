import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import type { PortalMaterialItem, PortalMaterialTreeNode, TestStructureResponse } from '../types'

// What the student has begun and not sent — the comment, the review language,
// the ticks of a test — outlives a reload and a walk to another step, and
// nothing else: not the work accepted, the session, or the test it was given to.

const api = vi.hoisted(() => ({
  me: vi.fn(),
  courseMaterials: vi.fn(),
  material: vi.fn(),
  submissions: vi.fn(),
  submitTask: vi.fn(),
  submitTest: vi.fn(),
  testStructure: vi.fn(),
  estimateTask: vi.fn(),
  submissionPolicy: vi.fn(),
  languages: vi.fn(),
  billingOutlook: vi.fn(),
}))
vi.mock('../api/portalClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/portalClient')>()
  return { ...actual, portalApi: { ...actual.portalApi, ...api } }
})

import { PortalApp } from '../App'
import { PortalApiError } from '../api/portalClient'
import { resetPortalLanguages } from '../languages'
import { usePortalSession } from '../stores/session'

const T = '019eda80-67ea-7060-b4c4-9dc85761690e'
const KEY = 'cs_portal_drafts'

const task = (id: string, label: string, more: Partial<PortalMaterialItem> = {}): PortalMaterialItem => ({
  id,
  kind: 'task',
  label,
  source_type: 'text',
  order: 0,
  task_type: 'task',
  base: null,
  overlay: { presentation: null, last: null, best: null },
  ...more,
})
const TREE: PortalMaterialTreeNode = {
  id: 'r',
  title: 'Python Starter',
  order: 0,
  default_language: 'ukr',
  documents: [],
  children: [
    {
      id: 'n1',
      title: 'Вступ',
      order: 0,
      default_language: null,
      documents: [
        task('h1', 'Позивний'),
        task('h2', 'Квиток'),
        task('q1', 'Рядки', { task_type: 'test', test_form: true }),
      ],
      children: [],
    },
  ],
}
const QUESTIONS: TestStructureResponse = {
  version: 'v1',
  accepting_answers: true,
  questions: ['1', '2'].map((number) => ({
    number,
    text: `Питання ${number}`,
    options: [
      { label: 'а', text: `перша ${number}` },
      { label: 'б', text: `друга ${number}` },
    ],
  })),
}
const NAME: Record<string, string> = { h1: 'Позивний', h2: 'Квиток', q1: 'Рядки' }

const signIn = (studentId = 's1') =>
  usePortalSession.getState().setSession({ token: 'jwt', tenantId: T, studentId, displayName: null })

/** A page loaded anew: nothing is left of the one before but what the tab keeps. */
async function load(step = 'h1') {
  cleanup()
  const router = createMemoryRouter([{ path: '*', element: <PortalApp /> }], {
    initialEntries: [`/${T}/courses/r/lessons/n1/${step}`],
  })
  render(<RouterProvider router={router} />)
  await screen.findByRole('heading', { level: 2, name: NAME[step] })
  if (step === 'q1') await screen.findByRole('checkbox', { name: 'а) перша 1' })
  // The languages, the policy, the price.
  await act(async () => {})
  return router
}

const comment = () => screen.getByLabelText('Коментар')
const language = () => screen.getByLabelText<HTMLSelectElement>('Мова рецензії')
const write = (value: string) => fireEvent.change(comment(), { target: { value } })
const box = (name: string) => screen.getByRole('checkbox', { name })
const ticked = () =>
  screen.getAllByRole<HTMLInputElement>('checkbox').map((b) => b.checked)

function sendWork() {
  fireEvent.change(screen.getByLabelText(/^(Вибрати файли|Файл рішення)$/), {
    target: { files: [new File(['print()'], 'main.py')] },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Надіслати на перевірку' }))
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  window.scrollTo = vi.fn() as typeof window.scrollTo
  Element.prototype.scrollIntoView = vi.fn()
  resetPortalLanguages()
  for (const mock of Object.values(api)) mock.mockReset()
  api.me.mockResolvedValue({ interface_language: null })
  api.courseMaterials.mockResolvedValue(TREE)
  api.material.mockResolvedValue({ kind: 'external', url: 'https://example.com/x', slide_urls: null })
  api.submissions.mockResolvedValue([])
  api.submissionPolicy.mockResolvedValue({ policies: {} })
  api.testStructure.mockResolvedValue(QUESTIONS)
  api.languages.mockResolvedValue({
    items: [
      { code: 'ukr', name_native: 'українська', name_en: 'Ukrainian' },
      { code: 'eng', name_native: 'English', name_en: 'English' },
    ],
    total: 2,
  })
  api.estimateTask.mockResolvedValue({
    price_units: 0,
    available_units: 0,
    enough: true,
    missing_units: 0,
    charging_enabled: false,
    basis: 'typical',
    paid_by: 'self',
  })
  api.submitTask.mockResolvedValue({ submission_id: 'new', status: 'received', duplicate: false })
  api.submitTest.mockResolvedValue({ submission_id: 'new', status: 'received', duplicate: false })
  api.billingOutlook.mockResolvedValue({
    reviews_left: null,
    warning: null,
    expiring_soon: null,
    paid_by: 'self',
  })
  signIn()
})

describe('homework', () => {
  async function begin() {
    await load()
    write('чому не працює input?')
    fireEvent.change(language(), { target: { value: 'eng' } })
  }

  it('a reload keeps the comment and the review language', async () => {
    await begin()
    await load()
    expect(comment()).toHaveValue('чому не працює input?')
    expect(language()).toHaveValue('eng')
  })

  it('another step has its own, and back is what was left', async () => {
    await begin()
    await load('h2')
    expect(comment()).toHaveValue('')
    expect(language()).toHaveValue('')
    write('друге')
    await load()
    expect(comment()).toHaveValue('чому не працює input?')
    await load('h2')
    expect(comment()).toHaveValue('друге')
  })

  it('goes with the work accepted', async () => {
    await begin()
    sendWork()
    expect(await screen.findByText("Роботу надіслано. Зазвичай перевірка триває кілька хвилин, а коли робіт багато — трохи довше, можливо, до кількох десятків хвилин. Результат з'явиться тут сам, сторінку можна закрити.")).toBeVisible()
    await load()
    expect(comment()).toHaveValue('')
    expect(language()).toHaveValue('')
  })

  it.each<[string, () => Promise<unknown>]>([
    ['refused', () => Promise.reject(new PortalApiError(422, 'x', { detail: { code: 'size_limit' } }))],
    ['lost on the way', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['sent before', () => Promise.resolve({ submission_id: 'a', status: 'completed', duplicate: true })],
  ])('stays when the work is %s', async (_, answer) => {
    api.submitTask.mockImplementation(answer)
    await begin()
    sendWork()
    await waitFor(() => expect(api.submitTask).toHaveBeenCalled())
    await act(async () => {})
    await load()
    expect(comment()).toHaveValue('чому не працює input?')
    expect(language()).toHaveValue('eng')
  })

  it('what is added in the form while the work is on its way stays, here and after a reload', async () => {
    let accept!: () => void
    api.submitTask.mockReturnValue(
      new Promise((resolve) => {
        accept = () => resolve({ submission_id: 'new', status: 'received', duplicate: false })
      }),
    )
    await begin()
    sendWork()
    await waitFor(() => expect(api.submitTask).toHaveBeenCalled())
    write('а ще питання')
    await act(async () => accept())
    expect(comment()).toHaveValue('а ще питання')
    await load()
    expect(comment()).toHaveValue('а ще питання')
  })

  // Gone to another step and back while the work is on its way.
  describe('back before the answer', () => {
    async function sentAndBack() {
      let answer!: (how: 'accepted' | 'refused') => void
      api.submitTask.mockReturnValue(
        new Promise((resolve, reject) => {
          answer = (how) =>
            how === 'accepted'
              ? resolve({ submission_id: 'new', status: 'received', duplicate: false })
              : reject(new TypeError('Failed to fetch'))
        }),
      )
      const router = await load()
      write('про цю роботу')
      sendWork()
      await waitFor(() => expect(api.submitTask).toHaveBeenCalled())
      for (const step of ['h2', 'h1']) {
        await act(() => router.navigate(`/${T}/courses/r/lessons/n1/${step}`))
        await screen.findByRole('heading', { level: 2, name: NAME[step] })
      }
      return (how: 'accepted' | 'refused') => act(async () => answer(how))
    }

    it('the comment is not there to go with the next work', async () => {
      const answer = await sentAndBack()
      expect(comment()).toHaveValue('')
      await answer('accepted')
      expect(comment()).toHaveValue('')
      await load()
      expect(comment()).toHaveValue('')
    })

    it('what is written meanwhile stays when the work is accepted', async () => {
      const answer = await sentAndBack()
      write('про наступну')
      await answer('accepted')
      expect(comment()).toHaveValue('про наступну')
      await load()
      expect(comment()).toHaveValue('про наступну')
    })

    it('refused: the comment is there again on the next visit', async () => {
      const answer = await sentAndBack()
      await answer('refused')
      await load()
      expect(comment()).toHaveValue('про цю роботу')
    })

    it('refused: what is written meanwhile stands, the rest of it is back', async () => {
      const answer = await sentAndBack()
      await screen.findByRole('option', { name: 'English' })
      fireEvent.change(language(), { target: { value: 'eng' } })
      await answer('refused')
      await load()
      expect(comment()).toHaveValue('про цю роботу')
      expect(language()).toHaveValue('eng')
    })

    it('signed out meanwhile: a refusal brings nothing back', async () => {
      const answer = await sentAndBack()
      act(() => usePortalSession.getState().clear())
      await answer('refused')
      expect(sessionStorage.getItem(KEY)).toBeNull()
    })

    it('a reload in the middle of it keeps the comment', async () => {
      await sentAndBack()
      expect(sessionStorage.getItem(KEY)).toContain('про цю роботу')
    })
  })

  it('a comment taken back leaves nothing kept', async () => {
    await load()
    write('чому')
    expect(sessionStorage.getItem(KEY)).toContain('чому')
    write('')
    expect(sessionStorage.getItem(KEY) ?? '').not.toContain('h1')
  })

  it('no file is kept, nor its name', async () => {
    await begin()
    fireEvent.change(screen.getByLabelText('Вибрати файли'), {
      target: { files: [new File(['print()'], 'main.py')] },
    })
    write('ще')
    expect(sessionStorage.getItem(KEY)).not.toContain('main.py')
  })

  it('goes with the session', async () => {
    await begin()
    act(() => usePortalSession.getState().clear())
    expect(sessionStorage.getItem(KEY)).toBeNull()
    signIn()
    await load()
    expect(comment()).toHaveValue('')
  })

  // Signed out and in as another in a second tab: this one hears of it on reload.
  it('is not shown to another student', async () => {
    await begin()
    signIn('s2')
    await load()
    expect(comment()).toHaveValue('')
    expect(language()).toHaveValue('')
  })

  it('a language no longer offered is not sent behind the field’s back', async () => {
    await begin()
    resetPortalLanguages()
    api.languages.mockRejectedValue(new Error('offline'))
    await load()
    expect(language()).toHaveValue('')
    sendWork()
    await waitFor(() => expect(api.submitTask).toHaveBeenCalled())
    expect(api.submitTask.mock.calls[0]![1].get('response_language')).toBe('ukr')
  })
})

describe('a test', () => {
  async function begin() {
    await load('q1')
    fireEvent.click(box('б) друга 1'))
    fireEvent.change(language(), { target: { value: 'eng' } })
  }
  const BEGUN = [false, true, false, false]
  const NONE = [false, false, false, false]

  it('half answered: a reload and another step keep the ticks', async () => {
    await begin()
    await load('q1')
    expect(ticked()).toEqual(BEGUN)
    expect(language()).toHaveValue('eng')
    await load('h1')
    await load('q1')
    expect(ticked()).toEqual(BEGUN)
    // And they are what is sent.
    fireEvent.click(box('а) перша 2'))
    fireEvent.click(screen.getByRole('button', { name: /Надіслати відповіді/ }))
    await waitFor(() => expect(api.submitTest).toHaveBeenCalled())
    expect(api.submitTest.mock.calls[0]![1]).toMatchObject({
      answers: { '1': ['б'], '2': ['а'] },
      test_version: 'v1',
      response_language: 'eng',
    })
  })

  it('goes with the answers accepted, stays with the ones refused', async () => {
    await begin()
    fireEvent.click(box('а) перша 2'))
    api.submitTest.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    fireEvent.click(screen.getByRole('button', { name: /Надіслати відповіді/ }))
    expect(await screen.findByText(/Не вдалося надіслати/)).toBeVisible()
    await load('q1')
    expect(ticked()).toEqual([false, true, true, false])
    fireEvent.click(screen.getByRole('button', { name: /Надіслати відповіді/ }))
    expect(await screen.findByText("Роботу надіслано. Зазвичай перевірка триває кілька хвилин, а коли робіт багато — трохи довше, можливо, до кількох десятків хвилин. Результат з'явиться тут сам, сторінку можна закрити.")).toBeVisible()
    await load('q1')
    expect(ticked()).toEqual(NONE)
  })

  it('the ticks on their way are not begun again on another visit', async () => {
    let accept!: () => void
    api.submitTest.mockReturnValue(
      new Promise((resolve) => {
        accept = () => resolve({ submission_id: 'new', status: 'received', duplicate: false })
      }),
    )
    await begin()
    fireEvent.click(box('а) перша 2'))
    fireEvent.click(screen.getByRole('button', { name: /Надіслати відповіді/ }))
    await waitFor(() => expect(api.submitTest).toHaveBeenCalled())
    await load('q1')
    expect(ticked()).toEqual(NONE)
    fireEvent.click(box('б) друга 1'))
    await act(async () => accept())
    await load('q1')
    expect(ticked()).toEqual(BEGUN)
  })

  it('gone to another step and back before a refusal: the answers are there on the next visit', async () => {
    let refuse!: () => void
    api.submitTest.mockReturnValue(
      new Promise((_, reject) => {
        refuse = () => reject(new TypeError('Failed to fetch'))
      }),
    )
    const router = await load('q1')
    for (const name of ['б) друга 1', 'а) перша 2']) fireEvent.click(box(name))
    fireEvent.change(language(), { target: { value: 'eng' } })
    fireEvent.click(screen.getByRole('button', { name: /Надіслати відповіді/ }))
    await waitFor(() => expect(api.submitTest).toHaveBeenCalled())
    for (const step of ['h1', 'q1']) {
      await act(() => router.navigate(`/${T}/courses/r/lessons/n1/${step}`))
      await screen.findByRole('heading', { level: 2, name: NAME[step] })
    }
    await screen.findByRole('checkbox', { name: 'а) перша 1' })
    expect(ticked()).toEqual(NONE)
    await act(async () => refuse())
    await load('q1')
    expect(ticked()).toEqual([false, true, true, false])
    expect(language()).toHaveValue('eng')
  })

  it('on a phone the whole row of an answer is a target for a finger', async () => {
    await load('q1')
    expect(box('а) перша 1').closest('label')).toHaveClass('flex', 'max-lg:min-h-11')
  })

  it('another version of the test: the ticks were given to other questions', async () => {
    await begin()
    api.testStructure.mockResolvedValue({ ...QUESTIONS, version: 'v2' })
    await load('q1')
    expect(ticked()).toEqual(NONE)
    // The author put the old one back: they do not come from the dead.
    api.testStructure.mockResolvedValue(QUESTIONS)
    await load('q1')
    expect(ticked()).toEqual(NONE)
  })
})

describe('what is kept cannot be trusted', () => {
  it.each([
    ['not JSON', '{oops'],
    ['null', 'null'],
    ['a list', '[1,2]'],
    ['other types', JSON.stringify({ student: 's1', tasks: { h1: { note: 5, language: {} }, q1: { test: 7 } } })],
    [
      'ticks of another shape',
      JSON.stringify({
        student: 's1',
        tasks: { h1: null, q1: { test: { version: 'v1', ticked: { '1': 'б', '2': ['я', 3, null] } } } },
      }),
    ],
  ])('%s: the forms open empty and work', async (_, garbage) => {
    sessionStorage.setItem(KEY, garbage)
    await load()
    expect(comment()).toHaveValue('')
    expect(language()).toHaveValue('')
    write('нове')
    await load()
    expect(comment()).toHaveValue('нове')
    sessionStorage.setItem(KEY, garbage)
    await load('q1')
    expect(ticked()).toEqual([false, false, false, false])
    fireEvent.click(box('б) друга 2'))
    fireEvent.click(box('а) перша 1'))
    fireEvent.click(screen.getByRole('button', { name: /Надіслати відповіді/ }))
    await waitFor(() => expect(api.submitTest).toHaveBeenCalled())
    expect(api.submitTest.mock.calls[0]![1].answers).toEqual({ '1': ['а'], '2': ['б'] })
  })

  it('no storage at all: the form works as it did', async () => {
    const refused = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    await load()
    write('питання')
    expect(comment()).toHaveValue('питання')
    sendWork()
    expect(await screen.findByText("Роботу надіслано. Зазвичай перевірка триває кілька хвилин, а коли робіт багато — трохи довше, можливо, до кількох десятків хвилин. Результат з'явиться тут сам, сторінку можна закрити.")).toBeVisible()
    refused.mockRestore()
  })
})
