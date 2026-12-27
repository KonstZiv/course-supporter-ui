import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { NodeDetailPanel } from './NodeDetailPanel'
import { useCourseStore } from '../../stores/course'
import type { AuthoredDocumentSummary, NodeWithDocuments } from '../../types/api'

vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => vi.fn(),
}))

const LECTURE: AuthoredDocumentSummary = {
  id: 'doc-1',
  course_node_id: 'node-1',
  source_type: 'presentation',
  material_role: 'educational',
  task_type: null,
  order: 0,
  filename: 'lecture2.pdf',
  title: null,
  summary_title: 'Змінні та типи даних',
  summary_description: null,
  source_url: 's3://bucket/lecture2.pdf',
  language: 'ukr',
  state: 'ready',
  processing_phase: 'ready',
  content_fingerprint: null,
  error_message: null,
  error_category: null,
  created_at: '',
}

const LINK: AuthoredDocumentSummary = {
  ...LECTURE,
  source_type: 'video',
  filename: null,
  source_url: 'https://youtu.be/abc123',
}

const TEST: AuthoredDocumentSummary = {
  ...LECTURE,
  source_type: 'test_object',
  task_type: 'test',
  filename: null,
  title: 'Тест про змінні',
  summary_title: null,
  source_url: 'test-object:',
}

function show(doc: AuthoredDocumentSummary) {
  const node: NodeWithDocuments = {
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
  useCourseStore.setState({
    tree: node,
    selectedNodeId: 'node-1',
    loading: false,
    error: null,
  })
  render(<NodeDetailPanel />)
}

describe('NodeDetailPanel — the kind and file of a material', () => {
  beforeEach(() => useCourseStore.getState().reset())

  it.each([
    ['a file', LECTURE, 'Презентація · lecture2.pdf'],
    ['a link, without its scheme', LINK, 'Відео · youtu.be/abc123'],
    ['a test written in the system', TEST, 'Тест'],
    ['a file that is the name itself', { ...LECTURE, summary_title: null }, 'Презентація'],
    ['a link that is the name itself', { ...LINK, summary_title: null }, 'Відео'],
  ])('%s: the line under the name', (_, material, line) => {
    show(material)
    const second = screen.getByTitle(line)
    expect(second).toHaveTextContent(line)
    expect(second).toHaveClass('truncate')
  })

  it('does not say the file name twice', () => {
    show({ ...LECTURE, summary_title: null })
    expect(screen.getAllByText(/lecture2\.pdf/)).toHaveLength(1)
  })

  it.each([
    ['task', 'Завдання'],
    ['short_task', 'Коротке завдання'],
    ['project', 'Проєкт'],
    ['test', 'Тест'],
  ] as const)('marks a %s task', (task_type, words) => {
    show({ ...LECTURE, source_type: 'text', task_type })
    expect(screen.getByText(words, { selector: 'span' })).toBeInTheDocument()
  })

  it('marks no type without one', () => {
    show(LECTURE)
    expect(screen.queryByText(/^(Тест|Коротке завдання|Завдання|Проєкт)$/)).toBeNull()
  })

  it('does not repeat «Тест» for a test written in the system', () => {
    show(TEST)
    expect(screen.getAllByText('Тест', { exact: true })).toHaveLength(1)
  })
})
