import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { NodeDetailPanel } from './NodeDetailPanel'
import { FlowContextMenu } from './FlowContextMenu'
import { useCourseStore } from '../../stores/course'
import { documentsApi } from '../../api/documents'
import { nodesApi } from '../../api/nodes'
import type { AuthorEstimateResponse, NodeWithDocuments } from '../../types/api'

// A file a task's program reads (course-supporter #835), from the pick to the
// request, in every place a file is added: the panel's button, its drop area
// and the menu of the canvas.

const billing = vi.hoisted(() => ({ estimateProcessing: vi.fn() }))
vi.mock('../../api/billing', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/billing')>()),
  ...billing,
}))

vi.mock('../../api/documents', () => ({
  documentsApi: {
    upload: vi.fn(),
    uploadUrl: vi.fn(),
    getStructure: vi.fn(),
  },
}))

const OFF: AuthorEstimateResponse = {
  price_units: 0,
  available_units: null,
  enough: true,
  missing_units: null,
  charging_enabled: false,
}
const ENOUGH: AuthorEstimateResponse = {
  price_units: 120,
  available_units: 1500,
  enough: true,
  missing_units: null,
  charging_enabled: true,
}

const NODE: NodeWithDocuments = {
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
}

const MB = 1024 * 1024
const CHECKBOX = /^Це файл до завдання/
const FIXED = 'Файл до завдання завжди навчальний.'
const TASK_PROMPT = /Якщо документ — це конкретне завдання/
const WHERE = /Файл до завдання студент завантажить під завданням/
const TOO_BIG = (name: string) =>
  `${name} перевищує ліміт 10 МБ для файлів до завдання`

function file(name: string, size = 4): File {
  const made = new File(['a,b\n'], name)
  Object.defineProperty(made, 'size', { value: size })
  return made
}

let pickers: HTMLInputElement[] = []

/** The panel's inputs: the drop area's hidden one, then the button's. */
function inPanel(files: File[], input: number) {
  fireEvent.change(panel()[input]!, { target: { files } })
}

function panel() {
  useCourseStore.setState({ tree: NODE, selectedNodeId: NODE.id })
  const { container } = render(
    <MemoryRouter>
      <NodeDetailPanel onOpenSummary={vi.fn()} />
    </MemoryRouter>,
  )
  return container.querySelectorAll('input[type=file]')
}

function inMenu(files: File[]) {
  render(
    <MemoryRouter>
      <FlowContextMenu
        position={{ x: 0, y: 0, nodeId: 'node-1', nodeTitle: 'N', isRoot: false }}
        onClose={vi.fn()}
        onGenerate={vi.fn()}
      />
    </MemoryRouter>,
  )
  fireEvent.click(screen.getByText('Завантажити матеріал'))
  const input = pickers[pickers.length - 1]!
  Object.defineProperty(input, 'files', { value: files, configurable: true })
  input.onchange?.(new Event('change'))
}

const PLACES: [string, (files: File[]) => void][] = [
  ['the panel button', (files) => inPanel(files, 1)],
  ['the drop area', (files) => inPanel(files, 0)],
  ['the canvas menu', inMenu],
]

async function opened() {
  return screen.findByRole('heading', { name: 'Тип документа' })
}

const uploadButton = () => screen.getByRole('button', { name: 'Завантажити' })
const educational = () => screen.getByRole('button', { name: /Навчальний/ })
const methodological = () => screen.getByRole('button', { name: /Методичний/ })

async function send() {
  await waitFor(() => expect(uploadButton()).toBeEnabled())
  fireEvent.click(uploadButton())
}

/** What each request carried: the file, its type, its role, its task kind. */
async function sent(count: number) {
  await waitFor(() =>
    expect(documentsApi.upload).toHaveBeenCalledTimes(count),
  )
  return vi
    .mocked(documentsApi.upload)
    .mock.calls.map(([, f, type, role, , task]) => [f.name, type, role, task])
}

beforeEach(() => {
  billing.estimateProcessing.mockReset().mockResolvedValue(OFF)
  vi.mocked(documentsApi.upload).mockReset().mockResolvedValue({} as never)
  vi.spyOn(nodesApi, 'getDetail').mockResolvedValue(NODE)
  pickers = []
  const realCreate = document.createElement.bind(document)
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
    const el = realCreate(tag)
    // The menu makes its picker by hand: no OS window, the test fills it.
    if (tag === 'input') {
      ;(el as HTMLInputElement).click = () => {}
      pickers.push(el as HTMLInputElement)
    }
    return el
  }) as typeof document.createElement)
})
afterEach(() => vi.restoreAllMocks())

describe.each(PLACES)('a data file from %s', (_, pick) => {
  it.each(['cities.csv', 'map.geojson', 'server.log', 'CITIES.CSV'])(
    '%s goes as a task’s file, with nothing to choose and no price',
    async (name) => {
      pick([file(name)])
      await opened()

      expect(educational()).toHaveAttribute('aria-pressed', 'true')
      expect(educational()).toBeDisabled()
      expect(methodological()).toBeDisabled()
      expect(educational()).toHaveAccessibleDescription(FIXED)
      expect(screen.queryByText(TASK_PROMPT)).toBeNull()
      expect(screen.queryByRole('checkbox')).toBeNull()
      expect(screen.getByText(WHERE)).toBeInTheDocument()
      expect(screen.queryByText(/вартість/)).toBeNull()

      await send()
      expect(await sent(1)).toEqual([[name, 'data', 'educational', null]])
      expect(billing.estimateProcessing).not.toHaveBeenCalled()
    },
  )

  it.each([
    ['rows.json', 'code'],
    ['rows.txt', 'text'],
  ])('%s stays what it was until the author says otherwise', async (name, type) => {
    pick([file(name)])
    await opened()
    expect(screen.getByRole('checkbox', { name: CHECKBOX })).not.toBeChecked()
    expect(screen.queryByText(WHERE)).toBeNull()

    fireEvent.click(educational())
    await send()
    expect(await sent(1)).toEqual([[name, type, 'educational', null]])
  })

  it.each(['rows.json', 'rows.txt', 'ROWS.TXT'])(
    '%s declared a task’s file goes as one',
    async (name) => {
      pick([file(name)])
      await opened()
      fireEvent.click(screen.getByRole('checkbox', { name: CHECKBOX }))

      expect(educational()).toBeDisabled()
      expect(screen.queryByText(TASK_PROMPT)).toBeNull()
      expect(screen.getByText(WHERE)).toBeInTheDocument()
      expect(screen.queryByText(/залишаться лише згадкою/)).toBeNull()

      await send()
      expect(await sent(1)).toEqual([[name, 'data', 'educational', null]])
    },
  )

  it('in a batch with a task the data file takes neither its kind nor its role', async () => {
    pick([file('task.docx'), file('cities.csv')])
    await opened()
    expect(screen.getByText(WHERE)).toBeInTheDocument()
    expect(screen.queryByText(FIXED)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Завдання' }))
    fireEvent.click(methodological())
    // The rest is methodological: the data file's own role is said.
    expect(screen.getByText(FIXED)).toBeInTheDocument()

    await send()
    expect(await sent(2)).toEqual([
      ['task.docx', 'text', 'methodological', 'task'],
      ['cities.csv', 'data', 'educational', null],
    ])
  })

  // The server puts each file at the end of the section, and a data file
  // belongs to the task before it.
  it('the data files of a batch are sent after the rest', async () => {
    pick([file('cities.csv'), file('task.docx'), file('map.geojson')])
    await opened()
    fireEvent.click(educational())

    await send()
    expect((await sent(3)).map(([name]) => name)).toEqual([
      'task.docx',
      'cities.csv',
      'map.geojson',
    ])
  })

  it('10 MB passes and a byte more is refused before the window', async () => {
    pick([file('fits.csv', 10 * MB), file('big.log', 10 * MB + 1)])
    await opened()

    expect(screen.getByText(TOO_BIG('big.log'))).toBeInTheDocument()
    await send()
    expect(await sent(1)).toEqual([['fits.csv', 'data', 'educational', null]])
  })
})

describe('the upload window and a data file', () => {
  const pick = PLACES[0]![1]

  it('the checkbox declares every .txt and .json of the batch, and nothing else', async () => {
    pick([file('a.txt'), file('b.json'), file('c.py')])
    await opened()
    fireEvent.click(screen.getByRole('checkbox', { name: CHECKBOX }))
    fireEvent.click(methodological())

    await send()
    expect(await sent(3)).toEqual([
      ['c.py', 'code', 'methodological', null],
      ['a.txt', 'data', 'educational', null],
      ['b.json', 'data', 'educational', null],
    ])
  })

  it('a test from YAML keeps its kind beside a data file', async () => {
    pick([file('quiz.yaml'), file('cities.csv')])
    await opened()
    fireEvent.click(screen.getByRole('button', { name: 'Тест' }))

    await send()
    expect(await sent(2)).toEqual([
      ['quiz.yaml', 'code', 'educational', 'test'],
      ['cities.csv', 'data', 'educational', null],
    ])
  })

  it('a kind chosen before the declaration does not hold the file back', async () => {
    pick([file('rows.txt')])
    await opened()
    fireEvent.click(screen.getByRole('button', { name: 'Тест' }))
    expect(uploadButton()).toBeDisabled()

    const box = screen.getByRole('checkbox', { name: CHECKBOX })
    fireEvent.click(box)
    expect(screen.queryByText(/Тест завантажується лише/)).toBeNull()
    fireEvent.click(box)
    // The author's own pick comes back.
    expect(screen.getByText(/Тест завантажується лише/)).toBeInTheDocument()
    fireEvent.click(box)

    await send()
    expect(await sent(1)).toEqual([['rows.txt', 'data', 'educational', null]])
  })

  it('the price is that of the rest of the batch', async () => {
    billing.estimateProcessing.mockResolvedValue(ENOUGH)
    pick([file('notes.md'), file('cities.csv')])
    await opened()

    expect(await screen.findByText(/приблизно 120 юнітів/)).toBeInTheDocument()
    expect(billing.estimateProcessing).toHaveBeenCalledTimes(1)
  })

  it('a declared file is priced no more', async () => {
    billing.estimateProcessing.mockResolvedValue(ENOUGH)
    pick([file('rows.txt')])
    await opened()
    expect(await screen.findByText(/приблизно 120 юнітів/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('checkbox', { name: CHECKBOX }))
    await waitFor(() => expect(screen.queryByText(/юнітів\./)).toBeNull())
  })

  it('a declared file over 10 MB is not sent, and the window says why', async () => {
    pick([file('huge.txt', 10 * MB + 1)])
    await opened()
    fireEvent.click(educational())
    await waitFor(() => expect(uploadButton()).toBeEnabled())

    const box = screen.getByRole('checkbox', { name: CHECKBOX })
    fireEvent.click(box)
    expect(screen.getByRole('alert')).toHaveTextContent(TOO_BIG('huge.txt'))
    expect(uploadButton()).toBeDisabled()
    expect(uploadButton()).toHaveAccessibleDescription(TOO_BIG('huge.txt'))

    // As a text it is not limited here: the server answers for it.
    fireEvent.click(box)
    expect(screen.queryByRole('alert')).toBeNull()
    await waitFor(() => expect(uploadButton()).toBeEnabled())
  })

  it('the declaration does not pass on to the next batch', async () => {
    const input = panel()[1]!
    fireEvent.change(input, { target: { files: [file('rows.txt')] } })
    await opened()
    fireEvent.click(screen.getByRole('checkbox', { name: CHECKBOX }))
    fireEvent.click(screen.getByRole('button', { name: 'Скасувати' }))

    fireEvent.change(input, { target: { files: [file('more.txt')] } })
    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: CHECKBOX })).not.toBeChecked(),
    )
  })
})
