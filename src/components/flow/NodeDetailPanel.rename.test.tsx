import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { NodeDetailPanel } from './NodeDetailPanel'
import { documentsApi } from '../../api/documents'
import { nodesApi } from '../../api/nodes'
import { ApiError } from '../../api/client'
import { useCourseStore } from '../../stores/course'
import type {
  AuthoredDocumentResponse,
  AuthoredDocumentSummary,
  NodeWithDocuments,
} from '../../types/api'

vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => vi.fn(),
}))

const OPEN = 'Змінити назву'
const FIELD = 'Назва матеріалу'
const SEEN = 'Цю назву бачать студенти.'
const EMPTY =
  'Якщо лишити поле порожнім, назву складе платформа за змістом матеріалу.'
const FORBIDDEN =
  'У назві є недопустимі символи. Приберіть їх і спробуйте ще раз.'
const LENGTH = 'Назва має бути в один рядок, від 1 до 200 знаків.'
const FAILED =
  'Не вдалося зберегти назву — спробуйте ще раз. Якщо повториться, напишіть нам.'

const LECTURE: AuthoredDocumentSummary = {
  id: 'doc-1',
  course_node_id: 'node-1',
  source_type: 'presentation',
  material_role: 'educational',
  task_type: null,
  order: 0,
  filename: 'lesson.pdf',
  title: null,
  summary_title: 'Змінні та типи даних',
  summary_description: null,
  source_url: 's3://bucket/lesson.pdf',
  language: 'ukr',
  state: 'ready',
  processing_phase: 'ready',
  content_fingerprint: null,
  error_message: null,
  error_category: null,
  created_at: '',
}

const TEST: AuthoredDocumentSummary = {
  ...LECTURE,
  id: 'test-1',
  source_type: 'test_object',
  task_type: 'test',
  filename: null,
  title: 'Тест про змінні',
  summary_title: null,
  source_url: 'test-object:',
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

/** The panel with one material, its name window open. */
function openWindow(doc: AuthoredDocumentSummary) {
  useCourseStore.setState({
    tree: nodeWith(doc),
    selectedNodeId: 'node-1',
    loading: false,
    error: null,
  })
  render(<NodeDetailPanel />)
  fireEvent.click(screen.getByTitle(OPEN))
  const dialog = screen.getByRole('dialog', { name: FIELD })
  return {
    dialog,
    field: within(dialog).getByRole<HTMLInputElement>('textbox', { name: FIELD }),
    save: within(dialog).getByRole('button', { name: 'Зберегти' }),
  }
}

describe('NodeDetailPanel — the author renames a material', () => {
  const update = vi.spyOn(documentsApi, 'update')
  const getDetail = vi.spyOn(nodesApi, 'getDetail')

  beforeEach(() => {
    useCourseStore.getState().reset()
    update.mockResolvedValue({} as AuthoredDocumentResponse)
    getDetail.mockResolvedValue(nodeWith(LECTURE))
  })
  afterEach(() => {
    update.mockReset()
    getDetail.mockReset()
  })

  it("opens with the author's own name in the field", () => {
    const { field } = openWindow({ ...LECTURE, title: 'Лекція 1' })
    expect(field).toHaveValue('Лекція 1')
  })

  // Students do not see a methodological material; a test has no automatic name.
  it.each([
    ['an educational material: both sentences', LECTURE, `${SEEN} ${EMPTY}`],
    [
      'a methodological material: nothing about students',
      { ...LECTURE, material_role: 'methodological' as const },
      EMPTY,
    ],
    ['a test: nothing about an empty field', TEST, SEEN],
  ])('the hint of %s', (_, material, hint) => {
    const { field } = openWindow(material)
    expect(field).toHaveAccessibleDescription(hint)
  })

  it.each([
    ['the name from the summary', 'Змінні та типи даних', 'Змінні та типи даних'],
    ['the file name when there is no summary', null, 'lesson.pdf'],
  ])('without one the field is empty over %s', (_, summary_title, placeholder) => {
    const { field } = openWindow({ ...LECTURE, summary_title })
    expect(field).toHaveValue('')
    expect(field).toHaveAttribute('placeholder', placeholder)
  })

  it('saves the trimmed name, re-reads the tree and closes', async () => {
    getDetail.mockResolvedValue(nodeWith({ ...LECTURE, title: 'Лекція 1' }))
    const { field, save } = openWindow(LECTURE)
    fireEvent.change(field, { target: { value: '  Лекція 1  ' } })
    fireEvent.click(save)

    expect(await screen.findByText('Лекція 1')).toBeInTheDocument()
    expect(update).toHaveBeenCalledExactlyOnceWith('doc-1', { title: 'Лекція 1' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('an empty field gives the material back its automatic name', async () => {
    const { field, save } = openWindow({ ...LECTURE, title: 'Лекція 1' })
    fireEvent.change(field, { target: { value: '   ' } })
    fireEvent.click(save)

    expect(await screen.findByText('Змінні та типи даних')).toBeInTheDocument()
    expect(update).toHaveBeenCalledExactlyOnceWith('doc-1', { title: null })
  })

  it('a test keeps a name: an empty field cannot be saved', () => {
    const { field, save } = openWindow(TEST)
    expect(field).toHaveValue('Тест про змінні')
    expect(save).toBeEnabled()

    fireEvent.change(field, { target: { value: '   ' } })
    expect(save).toBeDisabled()
    fireEvent.submit(field)
    expect(update).not.toHaveBeenCalled()
  })

  it.each([
    [
      '400 SECURITY_REJECTED',
      new ApiError(400, 'API error 400', {
        detail: { code: 'SECURITY_REJECTED', category: 'zero_width', details: 'raw' },
      }),
      FORBIDDEN,
    ],
    [
      '422 of the schema',
      new ApiError(422, 'API error 422', {
        detail: [{ loc: ['body', 'title'], msg: 'raw', type: 'value_error' }],
      }),
      LENGTH,
    ],
    ['400 of another kind', new ApiError(400, 'API error 400', null), FAILED],
    ['404', new ApiError(404, 'API error 404', { detail: 'raw' }), FAILED],
    ['no connection', new TypeError('Failed to fetch'), FAILED],
  ])('%s: its words by the field, the window and the name stay', async (_, refusal, words) => {
    update.mockRejectedValue(refusal)
    const { dialog, field, save } = openWindow(LECTURE)
    fireEvent.change(field, { target: { value: 'Нова назва' } })
    fireEvent.click(save)

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(words)
    expect(field).toHaveValue('Нова назва')
    expect(getDetail).not.toHaveBeenCalled()

    // The next edit is a new try: the old refusal no longer describes it.
    fireEvent.change(field, { target: { value: 'Інша назва' } })
    expect(within(dialog).queryByRole('alert')).toBeNull()
    expect(save).toBeEnabled()
  })

  it('a saved name is not called unsaved when the tree could not be re-read', async () => {
    getDetail.mockRejectedValue(new TypeError('Failed to fetch'))
    const { field, save } = openWindow(LECTURE)
    fireEvent.change(field, { target: { value: 'Лекція 1' } })
    fireEvent.click(save)

    await waitFor(() => expect(getDetail).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByText(FAILED)).toBeNull()
  })

  it('«Скасувати» sends nothing', () => {
    const { dialog, field } = openWindow(LECTURE)
    fireEvent.change(field, { target: { value: 'Лекція 1' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Скасувати' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(update).not.toHaveBeenCalled()
  })
})
