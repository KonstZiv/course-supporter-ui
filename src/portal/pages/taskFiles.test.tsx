import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import type { PortalMaterialItem, PortalMaterialTreeNode, PortalMediaResponse } from '../types'

// The data files of a task: a line for each over the task's text, and a link that is
// taken when the student presses "download", for it does not live long. Through the
// real router; the requests are mocked.

const api = vi.hoisted(() => ({
  me: vi.fn(),
  courseMaterials: vi.fn(),
  material: vi.fn(),
  submissions: vi.fn(),
  submission: vi.fn(),
  submitTask: vi.fn(),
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
// The languages are read once and kept by the module; here every test has them.
vi.mock('../languages', () => ({
  getPortalLanguages: () =>
    Promise.resolve([
      { code: 'ukr', name_native: 'українська', name_en: 'Ukrainian' },
      { code: 'eng', name_native: 'English', name_en: 'English' },
    ]),
}))

import { PortalApp } from '../App'
import { PortalApiError } from '../api/portalClient'
import { usePortalSession } from '../stores/session'
import { useServiceStatus } from '../../serviceStatus/store'

const T = '019eda80-67ea-7060-b4c4-9dc85761690e'
const CSV = { id: 'f1', label: 'Смуги поля', filename: 'field_bands.csv' }
const JSON_ = { id: 'f2', label: 'points.json', filename: 'points.json' }

const step = (id: string, more: Partial<PortalMaterialItem> = {}): PortalMaterialItem => ({
  id,
  kind: 'task',
  label: `Крок ${id}`,
  source_type: 'text',
  order: 0,
  task_type: 'task',
  base: null,
  overlay: { presentation: null, last: null, best: null },
  opened: true,
  files: [],
  ...more,
})
const reading = (id: string, more: Partial<PortalMaterialItem> = {}) =>
  step(id, { kind: 'material', task_type: null, overlay: null, ...more })

function given(...documents: PortalMaterialItem[]) {
  const tree: PortalMaterialTreeNode = {
    id: 'r',
    title: 'Python Starter',
    order: 0,
    default_language: 'ukr',
    documents: [],
    children: [{ id: 'n1', title: 'Вступ', order: 0, default_language: null, documents, children: [] }],
  }
  api.courseMaterials.mockResolvedValue(tree)
}

const widthBefore = window.innerWidth
async function openStep(id: string, width = 1280) {
  window.innerWidth = width
  const router = createMemoryRouter([{ path: '*', element: <PortalApp /> }], {
    initialEntries: [`/${T}/courses/r/lessons/n1/${id}`],
  })
  render(<RouterProvider router={router} />)
  await screen.findByRole('heading', { level: 2, name: `Крок ${id}` })
  await act(async () => {})
  return router
}

/** What the browser was told to fetch, by the links clicked for the student. */
let fetched: { href: string; target: string; download: boolean }[]
const link = (id: string, n = 1) => `https://files.example/${id}?signed=${n}`
const media = (id: string, n = 1): PortalMediaResponse => ({
  kind: 'file',
  url: link(id, n),
  slide_urls: null,
})
const download = (name: string) => screen.getByRole('button', { name: `Завантажити ${name}` })
const lineOf = (name: string) => screen.getByText(name).closest('li')!
const askedFor = (id: string) => api.material.mock.calls.filter(([asked]) => asked === id).length
const before = (a: Element, b: Element) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
const taskText = () => screen.getByText('Відкрити / Завантажити')

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  window.scrollTo = vi.fn() as typeof window.scrollTo
  Element.prototype.scrollIntoView = vi.fn()
  for (const mock of Object.values(api)) mock.mockReset()
  fetched = []
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    fetched.push({ href: this.href, target: this.target, download: this.hasAttribute('download') })
  })
  api.me.mockResolvedValue({ interface_language: null })
  api.material.mockImplementation((id: string) =>
    Promise.resolve(
      id.startsWith('f')
        ? media(id)
        : { kind: 'external', url: 'https://example.com/x', slide_urls: null },
    ),
  )
  api.submissions.mockResolvedValue([])
  api.submissionPolicy.mockResolvedValue({ policies: {} })
  api.estimateTask.mockResolvedValue({
    price_units: 0,
    available_units: 0,
    enough: true,
    missing_units: 0,
    charging_enabled: false,
    basis: 'typical',
    paid_by: 'self',
  })
  api.billingOutlook.mockResolvedValue({
    reviews_left: null,
    warning: null,
    expiring_soon: null,
    paid_by: 'self',
  })
  usePortalSession.getState().setSession({
    token: 'jwt',
    tenantId: T,
    studentId: '019edaa5-1111-7000-8000-000000000001',
    displayName: 'Олена',
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  window.innerWidth = widthBefore
})

describe('the files of a task', () => {
  it.each([
    ['homework', 'task'],
    ['a project', 'project'],
  ])('%s: a line for each, under the description and over the text', async (_, task_type) => {
    given(step('h1', { task_type, description: 'Знайдіть ділянку.', files: [CSV, JSON_] }))
    await openStep('h1')
    // By the name it is saved under: the student's program opens it by this name.
    for (const name of ['field_bands.csv', 'points.json']) {
      expect(within(lineOf(name)).getByText('Файл до завдання')).toBeVisible()
      expect(download(name)).toBeEnabled()
      expect(before(screen.getByText('Знайдіть ділянку.'), lineOf(name))).toBe(true)
      expect(before(lineOf(name), taskText())).toBe(true)
    }
    expect(before(lineOf('field_bands.csv'), lineOf('points.json'))).toBe(true)
  })

  it('a file whose name the server does not know goes by its label', async () => {
    given(step('h1', { files: [{ ...CSV, filename: null }] }))
    await openStep('h1')
    expect(download('Смуги поля')).toBeEnabled()
  })

  it.each([
    ['none', { files: [] }],
    ['an older server, which does not say', { files: undefined }],
  ])('%s: nothing is added', async (_, more) => {
    given(step('h1', more))
    await openStep('h1')
    expect(screen.queryByText('Файл до завдання')).toBeNull()
    expect(taskText()).toBeVisible()
  })

  it('on a phone: on the tab of the task, and the button is large enough for a finger', async () => {
    given(step('h1', { files: [CSV] }))
    await openStep('h1', 390)
    expect(within(screen.getByRole('tabpanel', { name: 'Завдання' })).getByText('field_bands.csv')).toBeVisible()
    expect(download('field_bands.csv')).toHaveClass('max-lg:min-h-11')
    fireEvent.click(screen.getByRole('tab', { name: 'Здати' }))
    expect(screen.getByText('field_bands.csv')).not.toBeVisible()
  })

  it('they are no steps and are not counted', async () => {
    given(reading('m1'), step('h1', { files: [CSV, JSON_] }))
    await openStep('h1')
    expect(screen.getByText(/^Крок 2 з 2\./)).toBeVisible()
    expect(screen.getByText(/^Пройдено 1 з 2 /)).toBeVisible()
  })
})

describe('the link is taken when the student presses', () => {
  it('not before; a fresh one for every press; the page stays', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    given(step('h1', { files: [CSV, JSON_] }))
    await openStep('h1')
    expect(askedFor('f1')).toBe(0)
    let n = 0
    api.material.mockImplementation((id: string) => Promise.resolve(media(id, ++n)))
    fireEvent.click(download('field_bands.csv'))
    await act(async () => {})
    expect(askedFor('f2')).toBe(0)
    // Not in a new tab, which a browser may not let open so late after the press.
    expect(fetched).toEqual([{ href: link('f1', 1), target: '', download: true }])
    await act(async () => vi.advanceTimersByTime(2000))
    fireEvent.click(download('field_bands.csv'))
    await act(async () => {})
    expect(fetched.map(({ href }) => href)).toEqual([link('f1', 1), link('f1', 2)])
  })

  it('two presses are one download, however fast the server is', async () => {
    given(step('h1', { files: [CSV] }))
    await openStep('h1')
    fireEvent.click(download('field_bands.csv'))
    fireEvent.click(download('field_bands.csv'))
    await act(async () => {})
    fireEvent.click(download('field_bands.csv'))
    await act(async () => {})
    expect(askedFor('f1')).toBe(1)
    expect(fetched).toHaveLength(1)
  })

  it('one on its way does not hold another', async () => {
    given(step('h1', { files: [CSV, JSON_] }))
    await openStep('h1')
    api.material.mockImplementation((id: string) =>
      id === 'f1' ? new Promise(() => {}) : Promise.resolve(media(id)),
    )
    fireEvent.click(download('field_bands.csv'))
    fireEvent.click(download('points.json'))
    await act(async () => {})
    expect(fetched.map(({ href }) => href)).toEqual([link('f2')])
  })

  it.each([
    ['the network is down', () => Promise.reject(new TypeError('x')), 'Не вдалося завантажити матеріал.'],
    ['a 503', () => Promise.reject(new PortalApiError(503, 'x', null)), 'Не вдалося завантажити матеріал.'],
    ['it is gone', () => Promise.reject(new PortalApiError(404, 'x', null)), 'Матеріал недоступний.'],
    [
      'there is no link in the answer',
      () => Promise.resolve({ kind: 'file', url: null, slide_urls: null }),
      'Не вдалося завантажити матеріал.',
    ],
  ])('%s: said by this file, the rest is whole, and it can be tried again', async (_, answer, words) => {
    given(step('h1', { files: [CSV, JSON_] }))
    await openStep('h1')
    api.material.mockImplementation(answer)
    fireEvent.click(download('field_bands.csv'))
    expect(await within(lineOf('field_bands.csv')).findByText(words)).toBeVisible()
    expect(screen.getAllByText(words)).toHaveLength(1)
    expect(taskText()).toBeVisible()
    expect(screen.getByLabelText('Вибрати файли')).toBeInTheDocument()
    expect(fetched).toEqual([])

    api.material.mockImplementation((id: string) => Promise.resolve(media(id)))
    fireEvent.click(download('field_bands.csv'))
    await waitFor(() => expect(fetched).toHaveLength(1))
    expect(screen.queryByText(words)).toBeNull()
  })
})

describe('a data file with no task before it', () => {
  it('is a step of its own with a "download" button, and is never shown on the page', async () => {
    given(
      reading('f7', { source_type: 'data', purpose: 'task_data', opened: false }),
      step('h1'),
    )
    api.material.mockResolvedValue({ kind: 'file', url: 'https://files.example/a.txt?s=1', slide_urls: null })
    await openStep('f7')
    expect(screen.getByText('Крок 1 з 2. Файл до завдання')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Завантажити' })).toHaveAttribute(
      'href',
      'https://files.example/a.txt?s=1',
    )
    expect(document.querySelector('iframe')).toBeNull()
  })
})

describe('the server was away, and is back', () => {
  const comeBack = async () => {
    act(() => useServiceStatus.getState().report('unreachable'))
    await act(async () => useServiceStatus.getState().recover())
  }

  it('the files of a task the author has added meanwhile, and its text not read then, are on the page', async () => {
    given(step('h1'))
    api.material.mockRejectedValue(new TypeError('Failed to fetch'))
    await openStep('h1')
    expect(screen.getByText('Не вдалося завантажити матеріал.')).toBeVisible()
    given(step('h1', { files: [CSV, JSON_] }))
    api.material.mockImplementation((id: string) => Promise.resolve(media(id)))
    await comeBack()
    await waitFor(() => expect(taskText()).toBeVisible(), { timeout: 3000 })
    expect(screen.queryByText('Не вдалося завантажити матеріал.')).toBeNull()
    expect(download('field_bands.csv')).toBeVisible()
    expect(download('points.json')).toBeVisible()
  })

  it('a file not had then: nothing is fetched unasked, the next press brings it', async () => {
    given(step('h1', { files: [CSV] }))
    await openStep('h1')
    api.material.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    fireEvent.click(download('field_bands.csv'))
    await waitFor(() => expect(lineOf('field_bands.csv')).toHaveTextContent('Не вдалося завантажити матеріал.'))
    const reread = api.courseMaterials.mock.calls.length
    await comeBack()
    await waitFor(() => expect(api.courseMaterials.mock.calls.length).toBeGreaterThan(reread), { timeout: 3000 })
    expect(fetched).toEqual([])
    fireEvent.click(download('field_bands.csv'))
    await waitFor(() => expect(fetched).toHaveLength(1))
    expect(lineOf('field_bands.csv')).not.toHaveTextContent('Не вдалося завантажити матеріал.')
  })
})
