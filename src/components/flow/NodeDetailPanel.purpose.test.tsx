import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { NodeDetailPanel } from './NodeDetailPanel'
import { FlowContextMenu } from './FlowContextMenu'
import { documentsApi } from '../../api/documents'
import { nodesApi } from '../../api/nodes'
import { ApiError } from '../../api/client'
import { useCourseStore } from '../../stores/course'
import { purposeOf } from '../../portal/purpose'
import { purposeKey } from '../../utils/materialPurpose'
import type {
  AuthoredDocumentResponse,
  AuthoredDocumentSummary,
  MaterialPurpose,
  NodeWithDocuments,
} from '../../types/api'

const OPEN = 'Змінити назву й призначення'
const OPEN_NAME = 'Змінити назву'
const TITLE = 'Назва й призначення'
const TITLE_NAME = 'Назва матеріалу'
const PURPOSE = 'Для чого цей матеріал'
const SEEN =
  'Ці слова студент бачить біля кроку заняття. Якщо не вказати, побачить лише вид матеріалу.'
const NOT_COUNTED =
  'Цей крок не враховується, коли студент бачить, скільки заняття пройдено.'
const FAILED =
  'Не вдалося зберегти зміни — спробуйте ще раз. Якщо повториться, напишіть нам.'
const NAME_FAILED =
  'Не вдалося зберегти назву — спробуйте ще раз. Якщо повториться, напишіть нам.'
const LENGTH = 'Назва має бути в один рядок, від 1 до 200 знаків.'
const RETRY = 'Перезапустити обробку (force)'
const ROLE = 'Натисніть щоб змінити тип'

const NOTES: AuthoredDocumentSummary = {
  id: 'doc-1',
  course_node_id: 'node-1',
  source_type: 'text',
  material_role: 'educational',
  task_type: null,
  order: 0,
  filename: '01-notes.md',
  title: null,
  summary_title: 'Змінні та типи даних',
  summary_description: null,
  source_url: 's3://bucket/01-notes.md',
  language: 'ukr',
  state: 'ready',
  processing_phase: 'ready',
  content_fingerprint: null,
  error_message: null,
  error_category: null,
  created_at: '',
  purpose: null,
}

const TEST: AuthoredDocumentSummary = {
  ...NOTES,
  source_type: 'test_object',
  task_type: 'test',
  filename: null,
  title: 'Тест про змінні',
  summary_title: null,
  source_url: 'test-object:',
}

const DATA: AuthoredDocumentSummary = {
  ...NOTES,
  source_type: 'data',
  filename: 'sales.csv',
  summary_title: null,
  source_url: 's3://bucket/sales.csv',
}

function nodeWith(doc: AuthoredDocumentSummary): NodeWithDocuments {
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
    authored_documents: [doc],
    children: [],
  }
}

function renderPanel(doc: AuthoredDocumentSummary) {
  useCourseStore.setState({
    tree: nodeWith(doc),
    selectedNodeId: 'node-1',
    loading: false,
    error: null,
  })
  return render(
    <MemoryRouter>
      <NodeDetailPanel />
    </MemoryRouter>,
  )
}

function openWindow(doc: AuthoredDocumentSummary) {
  renderPanel(doc)
  fireEvent.click(screen.getByTitle(OPEN))
  const dialog = screen.getByRole('dialog', { name: TITLE })
  return {
    dialog,
    name: within(dialog).getByRole<HTMLInputElement>('textbox', { name: TITLE_NAME }),
    list: within(dialog).getByRole<HTMLSelectElement>('combobox', { name: PURPOSE }),
    save: within(dialog).getByRole('button', { name: 'Зберегти' }),
  }
}

const words = (list: HTMLSelectElement) => [...list.options].map((option) => option.text)

const update = vi.spyOn(documentsApi, 'update')
const getDetail = vi.spyOn(nodesApi, 'getDetail')

beforeEach(() => {
  useCourseStore.getState().reset()
  update.mockResolvedValue({} as AuthoredDocumentResponse)
  getDetail.mockResolvedValue(nodeWith(NOTES))
})
afterEach(() => {
  update.mockReset()
  getDetail.mockReset()
})

const TEST_WORDS = ['Не вказано', 'Короткий тест', 'Тест до заняття']
const HOMEWORK_WORDS = [
  'Не вказано',
  "Домашнє завдання, обов'язкове",
  'Додаткове завдання, за бажанням',
]
const OTHER_WORDS = [
  'Не вказано',
  'Навчальне відео',
  'Презентація',
  'Конспект',
  'Файл до завдання',
]

describe('the window of a material — what it offers', () => {
  it.each<[string, Partial<AuthoredDocumentSummary>, string[]]>([
    ['a test written in the system', TEST, TEST_WORDS],
    ['an uploaded test', { task_type: 'test' }, TEST_WORDS],
    ['a short task', { task_type: 'short_task' }, HOMEWORK_WORDS],
    ['a task', { task_type: 'task' }, HOMEWORK_WORDS],
    [
      'a project: the required one is called what the student reads',
      { task_type: 'project' },
      ['Не вказано', 'Проєкт', 'Додаткове завдання, за бажанням'],
    ],
    ['a text', {}, OTHER_WORDS],
    ['a video', { source_type: 'video' }, OTHER_WORDS],
  ])('%s', (_, over, expected) => {
    const { list } = openWindow({ ...NOTES, ...over })
    expect(words(list)).toEqual(expected)
    expect(list).toHaveValue('')
  })

  it('keeps a stored purpose its kind does not offer', async () => {
    const { list, name, save } = openWindow({ ...NOTES, purpose: 'short_test' })
    expect(words(list)).toEqual([...OTHER_WORDS, 'Короткий тест'])
    expect(list).toHaveValue('short_test')

    fireEvent.change(name, { target: { value: 'Нова назва' } })
    fireEvent.click(save)

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(update).toHaveBeenCalledExactlyOnceWith('doc-1', { title: 'Нова назва' })
  })

  it('keeps a code this version has no words for, under words and not the code', () => {
    const { list } = openWindow({ ...NOTES, purpose: 'lab_work' as MaterialPurpose })
    expect(list).toHaveValue('lab_work')
    expect(words(list)).toEqual([...OTHER_WORDS, 'Інше призначення'])
  })

  it('promises a data file no name made from its content', () => {
    renderPanel(DATA)
    fireEvent.click(screen.getByTitle(OPEN_NAME))
    const field = within(screen.getByRole('dialog')).getByRole('textbox')
    expect(field).toHaveAccessibleDescription('Цю назву бачать студенти.')
  })

  it('says what the words are for, and when the step is not counted', () => {
    const { dialog, list } = openWindow(NOTES)
    expect(list).toHaveAccessibleDescription(SEEN)

    fireEvent.change(list, { target: { value: 'task_data' } })
    expect(list).toHaveAccessibleDescription(`${SEEN} ${NOT_COUNTED}`)

    fireEvent.change(list, { target: { value: 'notes' } })
    expect(within(dialog).queryByText(NOT_COUNTED, { exact: false })).toBeNull()
  })

  it('says it for an optional task too', () => {
    const { list } = openWindow({ ...NOTES, task_type: 'task', purpose: 'extra_homework' })
    expect(list).toHaveAccessibleDescription(`${SEEN} ${NOT_COUNTED}`)
  })

  it.each<[string, Partial<AuthoredDocumentSummary>]>([
    ['a methodological material', { material_role: 'methodological' }],
    ['a server without the field', { purpose: undefined }],
    ['a data file: the server says what it is for', DATA],
  ])('%s: the window as before', async (_, over) => {
    update.mockRejectedValue(new TypeError('Failed to fetch'))
    renderPanel({ ...NOTES, ...over })
    expect(screen.queryByTitle(OPEN)).toBeNull()
    fireEvent.click(screen.getByTitle(OPEN_NAME))
    const dialog = screen.getByRole('dialog', { name: TITLE_NAME })
    expect(within(dialog).queryByRole('combobox')).toBeNull()
    expect(within(dialog).queryByText(SEEN)).toBeNull()

    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Інша' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Зберегти' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(NAME_FAILED)
  })
})

describe('the window of a material — what it sends', () => {
  it('the purpose alone', async () => {
    getDetail.mockResolvedValue(nodeWith({ ...NOTES, purpose: 'notes' }))
    const { list, save } = openWindow(NOTES)
    fireEvent.change(list, { target: { value: 'notes' } })
    fireEvent.click(save)

    expect(await screen.findByText('Конспект · Текст · 01-notes.md')).toBeInTheDocument()
    expect(update).toHaveBeenCalledExactlyOnceWith('doc-1', { purpose: 'notes' })
  })

  it('both at once', async () => {
    const { list, name, save } = openWindow(NOTES)
    fireEvent.change(name, { target: { value: 'Лекція 1' } })
    fireEvent.change(list, { target: { value: 'slides' } })
    fireEvent.click(save)

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(update).toHaveBeenCalledExactlyOnceWith('doc-1', {
      title: 'Лекція 1',
      purpose: 'slides',
    })
  })

  it('«Не вказано» takes the purpose off', async () => {
    const { list, save } = openWindow({ ...NOTES, purpose: 'notes' })
    fireEvent.change(list, { target: { value: '' } })
    fireEvent.click(save)

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(update).toHaveBeenCalledExactlyOnceWith('doc-1', { purpose: null })
  })

  it('nothing changed: closed without a request', () => {
    const { list, name, save } = openWindow({ ...NOTES, title: 'Лекція 1', purpose: 'notes' })
    fireEvent.change(name, { target: { value: ' Лекція 1 ' } })
    fireEvent.change(list, { target: { value: 'slides' } })
    fireEvent.change(list, { target: { value: 'notes' } })
    fireEvent.click(save)

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(update).not.toHaveBeenCalled()
    expect(getDetail).not.toHaveBeenCalled()
  })

  it('shows what was saved, and takes it back, when the tree could not be re-read', async () => {
    getDetail.mockRejectedValue(new TypeError('Failed to fetch'))
    const { list, name, save } = openWindow(NOTES)
    fireEvent.change(name, { target: { value: 'Лекція 1' } })
    fireEvent.change(list, { target: { value: 'notes' } })
    fireEvent.click(save)

    expect(await screen.findByText('Конспект · Текст · 01-notes.md')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    // Back to what the old tree had: it is a change for the server.
    fireEvent.click(screen.getByTitle(OPEN))
    const dialog = screen.getByRole('dialog', { name: TITLE })
    const again = within(dialog).getByRole('combobox', { name: PURPOSE })
    expect(again).toHaveValue('notes')
    fireEvent.change(again, { target: { value: '' } })
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: '' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Зберегти' }))

    await waitFor(() => expect(update).toHaveBeenCalledTimes(2))
    expect(update).toHaveBeenLastCalledWith('doc-1', { title: null, purpose: null })
  })

  it('after such a save the arrows still wait for the tree', async () => {
    getDetail.mockRejectedValue(new TypeError('Failed to fetch'))
    const reorder = vi.spyOn(documentsApi, 'reorder')
    useCourseStore.setState({
      tree: {
        ...nodeWith(NOTES),
        authored_documents: [NOTES, { ...NOTES, id: 'doc-2', filename: '02.md', order: 1 }],
      },
      selectedNodeId: 'node-1',
      loading: false,
      error: null,
    })
    render(
      <MemoryRouter>
        <NodeDetailPanel />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getAllByTitle(OPEN)[0]!)
    fireEvent.change(screen.getByRole('combobox', { name: PURPOSE }), {
      target: { value: 'notes' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Зберегти' }))
    await waitFor(() => expect(getDetail).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    fireEvent.click(screen.getAllByRole('button', { name: /нижче|вниз/i })[0]!)

    await waitFor(() => expect(getDetail).toHaveBeenCalledTimes(2))
    expect(reorder).not.toHaveBeenCalled()
  })

  it('a refused name keeps the chosen purpose', async () => {
    update.mockRejectedValue(new ApiError(422, 'API error 422', null))
    const { dialog, list, name, save } = openWindow(NOTES)
    fireEvent.change(name, { target: { value: 'Нова назва' } })
    fireEvent.change(list, { target: { value: 'notes' } })
    fireEvent.click(save)

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(LENGTH)
    expect(list).toHaveValue('notes')
    expect(name).toHaveValue('Нова назва')
    // The refusal is the name's: the list does not read it out.
    expect(list).toHaveAccessibleDescription(SEEN)
  })

  it('a refusal of the purpose alone does not blame the name', async () => {
    update.mockRejectedValue(new ApiError(422, 'API error 422', null))
    const { dialog, list, save } = openWindow(NOTES)
    fireEvent.change(list, { target: { value: 'notes' } })
    fireEvent.click(save)

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(FAILED)
    expect(list).toHaveAccessibleDescription(`${FAILED} ${SEEN}`)
    expect(within(dialog).getByRole('link', { name: /Написати адміністраторові/ })).toBeInTheDocument()

    // Another choice is a new try.
    fireEvent.change(list, { target: { value: 'slides' } })
    expect(within(dialog).queryByRole('alert')).toBeNull()
  })

  it('a double press sends one request', () => {
    update.mockReturnValue(new Promise(() => {}))
    const { list, save } = openWindow(NOTES)
    fireEvent.change(list, { target: { value: 'notes' } })
    fireEvent.click(save)
    fireEvent.click(save)
    fireEvent.submit(list)

    expect(update).toHaveBeenCalledTimes(1)
    expect(list).toBeDisabled()
  })
})

describe('the material row', () => {
  it.each<[string, AuthoredDocumentSummary, string]>([
    ['the purpose first', { ...NOTES, purpose: 'notes' }, 'Конспект · Текст · 01-notes.md'],
    ['without one, as before', NOTES, 'Текст · 01-notes.md'],
    ['an older server, as before', { ...NOTES, purpose: undefined }, 'Текст · 01-notes.md'],
    ['a code without words, as before', { ...NOTES, purpose: 'lab_work' as MaterialPurpose }, 'Текст · 01-notes.md'],
    [
      'a purpose that says the kind: one word',
      { ...NOTES, source_type: 'presentation', purpose: 'slides' },
      'Презентація · 01-notes.md',
    ],
    // With no summary the file name is the name above, and is not repeated.
    ['a data file', DATA, 'Файл до завдання'],
    [
      'a named data file with that purpose',
      { ...DATA, title: 'Продажі', purpose: 'task_data' },
      'Файл до завдання · sales.csv',
    ],
  ])('%s', (_, doc, line) => {
    renderPanel(doc)
    expect(screen.getByText(line)).toBeInTheDocument()
  })

  it('a data file has its own icon, no reprocessing and no role to switch', () => {
    const { container } = renderPanel(DATA)
    expect(container.querySelector('svg.lucide-database')).not.toBeNull()
    expect(screen.queryByTitle(RETRY)).toBeNull()
    expect(screen.queryByTitle(ROLE)).toBeNull()
  })

  it('a project says so once: in the line, not again on a chip', () => {
    renderPanel({ ...NOTES, task_type: 'project', purpose: 'homework' })
    expect(screen.getByText('Проєкт · Текст · 01-notes.md')).toBeInTheDocument()
    expect(screen.queryByText('Проєкт')).toBeNull()
  })

  it('a project whose line says another thing keeps its chip', () => {
    renderPanel({ ...NOTES, task_type: 'project', purpose: 'extra_homework' })
    expect(screen.getByText('Проєкт')).toBeInTheDocument()
  })

  it('a text still has them', () => {
    renderPanel(NOTES)
    expect(screen.getByTitle(RETRY)).toBeInTheDocument()
    expect(screen.getByTitle(ROLE)).toBeInTheDocument()
  })
})

describe('reprocessing a section', () => {
  it('leaves a data file out: the server refuses it', async () => {
    const failed = (doc: AuthoredDocumentSummary, id: string) =>
      ({ ...doc, id, state: 'error' }) as unknown as AuthoredDocumentResponse
    vi.spyOn(documentsApi, 'list').mockResolvedValue([failed(DATA, 'data-1')])
    const retry = vi.spyOn(documentsApi, 'retry')

    render(
      <MemoryRouter>
        <FlowContextMenu
          position={{ x: 0, y: 0, nodeId: 'node-1', nodeTitle: 'Node', isRoot: false }}
          onClose={vi.fn()}
          onGenerate={vi.fn()}
        />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByText('Обробити матеріали'))

    expect(
      await screen.findByText(/^Матеріалів із помилкою в цьому розділі немає/),
    ).toBeInTheDocument()
    expect(retry).not.toHaveBeenCalled()
  })
})

describe('the words', () => {
  // The task's own type, where it changes the word.
  const STEPS: [MaterialPurpose, string | null, string][] = [
    ['lecture_video', null, 'portal.lesson.purpose.lectureVideo'],
    ['short_test', 'test', 'portal.lesson.purpose.shortTest'],
    ['slides', null, 'portal.lesson.purpose.slides'],
    ['notes', null, 'portal.lesson.purpose.notes'],
    ['lesson_test', 'test', 'portal.lesson.purpose.lessonTest'],
    ['homework', 'task', 'portal.lesson.purpose.requiredHomework'],
    ['homework', 'project', 'portal.lesson.purpose.project'],
    ['extra_homework', 'project', 'portal.lesson.purpose.extraHomework'],
    ['task_data', null, 'portal.lesson.purpose.taskData'],
  ]

  it.each(STEPS)('%s of %s: one key for the panel and the portal', (code, taskType, key) => {
    const step = {
      kind: taskType ? 'task' : 'material',
      task_type: taskType,
      source_type: 'text',
      purpose: code,
    } as const
    expect(purposeKey(code, taskType)).toBe(key)
    expect(purposeOf(step as Parameters<typeof purposeOf>[0])).toBe(key)
  })
})
