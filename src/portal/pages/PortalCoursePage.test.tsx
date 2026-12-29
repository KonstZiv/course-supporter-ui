import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { PortalCoursePage } from './PortalCoursePage'
import { portalApi, PortalApiError } from '../api/portalClient'
import type { PortalMaterialTreeNode } from '../types'

vi.mock('../api/portalClient', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../api/portalClient')>()
  return {
    ...actual,
    portalApi: {
      ...actual.portalApi,
      courseMaterials: vi.fn(),
      // The header asks who pays; the student pays here.
      billingOutlook: vi.fn(() =>
        Promise.resolve({
          reviews_left: null,
          warning: null,
          expiring_soon: null,
          paid_by: 'self',
        }),
      ),
    },
  }
})

const TENANT = '019eda80-67ea-7060-b4c4-9dc85761690e'
const mockedTree = vi.mocked(portalApi.courseMaterials)

const LONG_NAME = 'Завдання з довгою назвою, яку студент має прочитати до кінця, без жодних крапок'

const TREE: PortalMaterialTreeNode = {
  id: 'r',
  title: 'Демо-курс',
  order: 0,
  default_language: 'ukr',
  documents: [
    {
      id: 'm1',
      kind: 'material',
      label: 'Вступна лекція',
      source_type: 'video',
      order: 0,
      task_type: null,
      base: null,
      overlay: null,
    },
  ],
  children: [
    {
      id: 'n1',
      title: 'Розділ 1',
      order: 0,
      // Null on a child by contract — the language lives on the root only.
      default_language: null,
      documents: [
        {
          id: 't1',
          kind: 'task',
          label: LONG_NAME,
          source_type: 'text',
          order: 0,
          task_type: null,
          base: null,
          overlay: {
            presentation: { state: 'reviewed' as const, reason_code: null },
            last: { score: 85, verdict: { passed: true, correctness: 'correct' } },
            best: { score: 85, verdict: { passed: true, correctness: 'correct' } },
          },
        },
      ],
      children: [
        {
          id: 'n1a',
          title: 'Підрозділ',
          order: 0,
          default_language: null,
          documents: [
            {
              id: 'm2',
              kind: 'material',
              label: 'Слайди',
              source_type: 'presentation',
              order: 0,
              task_type: null,
              base: null,
              overlay: null,
            },
          ],
          children: [],
        },
      ],
    },
    {
      id: 'n2',
      title: 'Розділ 2',
      order: 1,
      default_language: null,
      documents: [],
      children: [
        { id: 'n2a', title: 'Порожній', order: 0, default_language: null, documents: [], children: [] },
      ],
    },
  ],
}

function renderCourse() {
  render(
    <MemoryRouter initialEntries={[`/${TENANT}/courses/r`]}>
      <Routes>
        <Route path="/:tenantId/courses/:rootId" element={<PortalCoursePage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('PortalCoursePage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('a lesson is a link to its page, with the number of its steps', async () => {
    mockedTree.mockResolvedValue(TREE)
    renderCourse()
    expect(await screen.findByRole('link', { name: 'Розділ 1' })).toHaveAttribute(
      'href',
      `/${TENANT}/courses/r/lessons/n1`,
    )
    // The nested section's material counts too.
    const steps = screen.getByRole('button', { name: 'Розділ 1 2 кроки' })
    expect(steps).toHaveTextContent('2 кроки')
    // On a phone: 44 px, for a finger.
    expect(steps).toHaveClass('max-lg:min-h-11')
  })

  it('the materials of a lesson are folded until asked for; each leads to its step', async () => {
    mockedTree.mockResolvedValue(TREE)
    renderCourse()
    const toggle = await screen.findByRole('button', { name: 'Розділ 1 2 кроки' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(LONG_NAME)).toBeNull()
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const row = screen.getByRole('link', { name: new RegExp(LONG_NAME) })
    expect(row).toHaveAttribute('href', `/${TENANT}/courses/r/lessons/n1/t1`)
    expect(within(row).getByText('85/100 · зараховано')).toBeInTheDocument()
    expect(within(row).getByText(LONG_NAME).className).not.toMatch(/truncate|line-clamp|nowrap/)
    // A nested section's material is a step of the same lesson.
    expect(screen.getByText('Підрозділ')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Слайди' })).toHaveAttribute(
      'href',
      `/${TENANT}/courses/r/lessons/n1/m2`,
    )
    fireEvent.click(toggle)
    expect(screen.queryByText(LONG_NAME)).toBeNull()
  })

  it('a lesson without a material, nested ones too, is a name and a word about it', async () => {
    mockedTree.mockResolvedValue(TREE)
    renderCourse()
    expect(await screen.findByText('Розділ 2')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Розділ 2/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Розділ 2/ })).toBeNull()
    expect(screen.getByText('Заняття ще готується.')).toBeInTheDocument()
  })

  it('a material outside the lessons stands above them and leads to its step', async () => {
    mockedTree.mockResolvedValue(TREE)
    renderCourse()
    const row = await screen.findByRole('link', { name: 'Вступна лекція' })
    expect(row).toHaveAttribute('href', `/${TENANT}/courses/r/lessons/r/m1`)
    expect(
      row.compareDocumentPosition(screen.getByText('Розділ 1')) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('shows "course not found" on a 404', async () => {
    mockedTree.mockRejectedValue(new PortalApiError(404, 'nope'))
    renderCourse()
    await waitFor(() => {
      expect(screen.getByText('Курс не знайдено.')).toBeInTheDocument()
    })
  })
})
