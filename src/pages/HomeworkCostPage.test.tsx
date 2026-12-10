import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { BillingSpendingResponse } from '../types/api'

// "Витрати ДЗ" in units, from the tasks of `GET /billing/spending` (BIL-E).
// The dollar report (`costApi`) is never asked. The current month is
// November 2026.
const api = vi.hoisted(() => ({ billingSpending: vi.fn() }))
vi.mock('../api/billing', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/billing')>()),
  ...api,
}))
vi.mock('../api/cost', () => ({
  costApi: {
    summary: vi.fn(),
    homework: vi.fn(),
    homeworkCourse: vi.fn(),
    homeworkTask: vi.fn(),
  },
}))

import { HomeworkCostPage } from './HomeworkCostPage'
import { LanguageProvider } from '../i18n/LanguageProvider'
import { loadPanelLanguage } from '../i18n/panelCatalogs'

const NB = '\u00a0'

const IDLE: BillingSpendingResponse = {
  period: { from: '2026-11-01', to: '2026-11-30' },
  charging_enabled: false,
  totals: { billed_units: 0, covered_units: 0 },
  courses: [],
  unlinked: { billed_units: 0, covered_units: 0 },
}

const SPENT: BillingSpendingResponse = {
  ...IDLE,
  charging_enabled: true,
  totals: { billed_units: 1600, covered_units: 25 },
  courses: [
    {
      course_node_id: 'c1',
      title: 'Python для початківців',
      billed_units: 1300,
      covered_units: 25,
      reviews_units: 1100,
      processing_units: 0,
      preparation_units: 200,
      tasks: [
        {
          authored_document_id: 't1',
          title: 'Цикли',
          reviews: 12,
          billed_units: 1100,
          covered_units: 25,
        },
        {
          authored_document_id: 't2',
          title: 'Тест: змінні',
          reviews: 0,
          billed_units: 200,
          covered_units: 0,
        },
      ],
    },
    {
      // Only processing: no tasks, not on this page.
      course_node_id: 'c2',
      title: 'Без завдань',
      billed_units: 300,
      covered_units: 0,
      reviews_units: 0,
      processing_units: 300,
      preparation_units: 0,
      tasks: [],
    },
  ],
}

const IDLE_TEXT =
  "Тут будуть ваші витрати в юнітах, пов'язані з домашніми завданнями, — з розбивкою " +
  "по курсах і завданнях. Вони з'являться, щойно платформа почне списувати юніти. " +
  'Зараз юніти не списуються.'

describe('HomeworkCostPage — spending in units', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-15T12:00:00Z'))
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('charging off: the text it had before, no tables, no subtitle', async () => {
    api.billingSpending.mockResolvedValue(IDLE)
    const { container } = render(
      <MemoryRouter>
        <HomeworkCostPage />
      </MemoryRouter>,
    )
    expect(await screen.findByText(IDLE_TEXT)).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 1, name: 'Витрати на перевірку ДЗ' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
    expect(container.querySelector('.page-subtitle')).toBeNull()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('loading and failed states show no subtitle', async () => {
    api.billingSpending.mockReturnValueOnce(new Promise(() => undefined))
    const { container, unmount } = render(
      <MemoryRouter>
        <HomeworkCostPage />
      </MemoryRouter>,
    )
    expect(container.querySelector('.page-subtitle')).toBeNull()
    unmount()

    api.billingSpending.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const failed = render(
      <MemoryRouter>
        <HomeworkCostPage />
      </MemoryRouter>,
    )
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(failed.container.querySelector('.page-subtitle')).toBeNull()
  })

  it('courses with tasks; each opens into its tasks and shows the subtitle', async () => {
    api.billingSpending.mockResolvedValue(SPENT)
    const { container } = render(
      <MemoryRouter>
        <HomeworkCostPage />
      </MemoryRouter>,
    )
    const course = await screen.findByRole('button', { name: /Python для початківців/ })
    expect(container.querySelector('.page-subtitle')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '«Гроші студентів»' })).toHaveAttribute(
      'href',
      '/students/money',
    )
    expect(course).toHaveAttribute('aria-expanded', 'false')
    expect(within(course).getByText('Витрачено: 1 300 юнітів')).toBeInTheDocument()
    expect(screen.queryByText('Без завдань')).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()

    fireEvent.click(course)
    expect(course).toHaveAttribute('aria-expanded', 'true')
    const table = screen.getByRole('table')
    expect(
      within(table).getAllByRole('columnheader').map((h) => h.textContent),
    ).toEqual(['Завдання', 'Перевірок', 'Витрачено', 'Покрито'])
    const loops = within(table).getByRole('row', { name: /Цикли/ })
    expect(within(loops).getAllByRole('cell').map((c) => c.textContent)).toEqual([
      '12',
      `1${NB}100`,
      '25',
    ])
    expect(within(table).getByRole('rowheader', { name: 'Тест: змінні' })).toBeInTheDocument()
  })

  it('a month without homework spending explains what counts and links to students money', async () => {
    api.billingSpending.mockResolvedValue({
      ...SPENT,
      courses: [SPENT.courses[1]!],
    })
    render(
      <MemoryRouter>
        <HomeworkCostPage />
      </MemoryRouter>,
    )
    expect(
      await screen.findByText('За цей місяць ви не платили за домашні завдання.'),
    ).toBeInTheDocument()
    const link = screen.getByRole('link', { name: '«Гроші студентів»' })
    expect(link).toHaveAttribute('href', '/students/money')
    expect(link.closest('.page-subtitle')).toHaveTextContent(
      'Тут — лише юніти, списані з вашого пакета.',
    )
  })

  it('in English: shows the subtitle with link and empty-month explanation', async () => {
    await loadPanelLanguage('en')
    api.billingSpending.mockResolvedValue({
      ...SPENT,
      courses: [SPENT.courses[1]!],
    })
    render(
      <MemoryRouter>
        <LanguageProvider language="en">
          <HomeworkCostPage />
        </LanguageProvider>
      </MemoryRouter>,
    )
    expect(
      await screen.findByText('You paid nothing for homework this month.'),
    ).toBeInTheDocument()
    const link = screen.getByRole('link', { name: '“Students\' money”' })
    expect(link).toHaveAttribute('href', '/students/money')
    expect(link.closest('.page-subtitle')).toHaveTextContent(
      'Only units charged to your package are here.',
    )
  })

  it('the month switch asks for the bounds of the month shown', async () => {
    api.billingSpending.mockResolvedValue(SPENT)
    render(
      <MemoryRouter>
        <HomeworkCostPage />
      </MemoryRouter>,
    )
    await screen.findByRole('button', { name: /Python для початківців/ })
    expect(api.billingSpending).toHaveBeenCalledWith('2026-11-01', '2026-11-30')
    expect(screen.getByRole('button', { name: 'Наступний місяць' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Попередній місяць' }))
    await waitFor(() =>
      expect(api.billingSpending).toHaveBeenLastCalledWith('2026-10-01', '2026-10-31'),
    )
  })

  it('shows no money, and never asks the dollar report', async () => {
    api.billingSpending.mockResolvedValue(SPENT)
    const { container } = render(
      <MemoryRouter>
        <HomeworkCostPage />
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: /Python для початківців/ }))
    const text = container.textContent ?? ''
    expect(text).not.toContain('$')
    expect(text).not.toContain('USD')
    expect(text).not.toMatch(/долар/i)
    const { costApi } = await import('../api/cost')
    for (const call of Object.values(costApi)) expect(call).not.toHaveBeenCalled()
  })
})
