import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type {
  AuthoredDocumentResponse,
  FileRoleProposal,
  FileRoles,
} from '../types/api'
import { ApiError } from '../api/client'
import { markRolesIntroSeen } from '../components/ui/rolesIntro'
import { ConfirmRolesPage } from './ConfirmRolesPage'

const { getMock, confirmMock, navigateMock, estimateMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  confirmMock: vi.fn(),
  navigateMock: vi.fn(),
  estimateMock: vi.fn(),
}))
// The confirmation starts a paid processing (BIL-E, place 5): its price is
// asked with the kind alone. Charging is off unless a test says otherwise.
vi.mock('../api/billing', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/billing')>()),
  estimateProcessing: estimateMock,
}))
// The kind alone: the server answers without a price, naming what it lacks.
const CHARGING_OFF = {
  price_units: null,
  available_units: null,
  enough: true,
  missing_units: null,
  charging_enabled: false,
  unpriced_reason: 'missing_features',
  missing_features: ['files', 'text_chars'],
}
vi.mock('../api/documents', () => ({
  documentsApi: { get: getMock, confirmFileRoles: confirmMock },
}))
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>()
  return { ...actual, useNavigate: () => navigateMock }
})

const PROPOSAL: FileRoleProposal = {
  files: {
    'src/app.ts': { role: 'full', reason: 'custom_source' },
    'package.json': { role: 'structure_only', reason: 'build_config: package.json' },
  },
  tree_digest: 'digest-1',
  computed_at: 't',
  removed: { count: 3 },
}

function makeDoc(fileRoles: FileRoles | null): AuthoredDocumentResponse {
  return {
    id: 'doc-1',
    course_node_id: 'node-1',
    course_root_id: 'root-1',
    source_type: 'code',
    material_role: 'educational',
    task_type: null,
    order: 0,
    filename: 'lesson.zip',
    title: null,
    source_url: 's3://x/lesson.zip',
    language: 'ukr',
    state: 'ready',
    processing_phase: 'awaiting_author',
    file_roles: fileRoles,
    job_id: null,
    error_message: null,
    error_category: null,
    created_at: '',
    updated_at: '',
  }
}

// The button waits for the price of the processing (place 5); then the click.
async function clickSave() {
  const save = await screen.findByRole('button', { name: 'Підтвердити й обробити' })
  await waitFor(() => expect(save).toBeEnabled())
  fireEvent.click(save)
}

function renderPage() {
  render(
    <MemoryRouter initialEntries={['/document/doc-1/confirm-roles']}>
      <Routes>
        <Route
          path="/document/:documentId/confirm-roles"
          element={<ConfirmRolesPage />}
        />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ConfirmRolesPage', () => {
  beforeEach(() => {
    getMock.mockReset()
    confirmMock.mockReset()
    navigateMock.mockReset()
    estimateMock.mockReset()
    estimateMock.mockResolvedValue(CHARGING_OFF)
    // Default: the educational block is already acknowledged, so the behaviour
    // tests below run without the first-visit modal. The modal-specific tests
    // clear the flag explicitly.
    localStorage.clear()
    markRolesIntroSeen()
  })

  it('renders each proposal file with its role and mapped reason (Р15)', async () => {
    getMock.mockResolvedValue(makeDoc({ proposal: PROPOSAL }))
    renderPage()
    expect(await screen.findByText('app.ts')).toBeInTheDocument()
    expect(screen.getByText('package.json')).toBeInTheDocument()
    expect(screen.getByText('власний код уроку')).toBeInTheDocument()
    expect(screen.getByText('конфігурація складання проєкту')).toBeInTheDocument()
    const appSelect = screen.getByLabelText(
      'Роль файла src/app.ts',
    ) as HTMLSelectElement
    expect(appSelect.value).toBe('full')
  })

  it("names the material as the rest of the panel does, the author's name first", async () => {
    getMock.mockResolvedValue({ ...makeDoc({ proposal: PROPOSAL }), title: 'Практика 1' })
    renderPage()
    expect(await screen.findByText('Практика 1')).toBeInTheDocument()
    expect(screen.queryByText('lesson.zip')).toBeNull()
  })

  it('wraps file names and reasons with break-words instead of truncate (DD-AP-L)', async () => {
    getMock.mockResolvedValue(makeDoc({ proposal: PROPOSAL }))
    renderPage()
    const fileName = await screen.findByText('app.ts')
    const reason = screen.getByText('власний код уроку')
    expect(fileName).toHaveClass('break-words')
    expect(fileName).not.toHaveClass('truncate')
    expect(reason).toHaveClass('break-words')
    expect(reason).not.toHaveClass('truncate')
  })

  it('shows the removed line when removed.count > 0', async () => {
    getMock.mockResolvedValue(makeDoc({ proposal: PROPOSAL }))
    renderPage()
    expect(await screen.findByTestId('removed-line')).toHaveTextContent('3')
  })

  it('hides the removed line when the count is zero', async () => {
    getMock.mockResolvedValue(
      makeDoc({ proposal: { ...PROPOSAL, removed: { count: 0 } } }),
    )
    renderPage()
    await screen.findByText('app.ts')
    expect(screen.queryByTestId('removed-line')).toBeNull()
  })

  it('saves the full per-file coverage + tree_digest, then navigates', async () => {
    getMock.mockResolvedValue(makeDoc({ proposal: PROPOSAL }))
    confirmMock.mockResolvedValue(makeDoc({ proposal: PROPOSAL }))
    renderPage()
    const appSelect = await screen.findByLabelText('Роль файла src/app.ts')
    fireEvent.change(appSelect, { target: { value: 'auxiliary' } })
    await clickSave()
    await waitFor(() => expect(confirmMock).toHaveBeenCalledTimes(1))
    expect(confirmMock).toHaveBeenCalledWith('doc-1', {
      files: { 'src/app.ts': 'auxiliary', 'package.json': 'structure_only' },
      tree_digest: 'digest-1',
    })
    await waitFor(() =>
      expect(navigateMock).toHaveBeenCalledWith(
        '/course/root-1?selected=node-1',
      ),
    )
  })

  it('on 409 file_roles_stale re-reads the document and shows a notice', async () => {
    getMock.mockResolvedValue(makeDoc({ proposal: PROPOSAL }))
    confirmMock.mockRejectedValue(
      new ApiError(409, 'stale', { code: 'file_roles_stale' }),
    )
    renderPage()
    await clickSave()
    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(2))
    expect(navigateMock).not.toHaveBeenCalled()
    expect(await screen.findByText(/екран оновлено/)).toBeInTheDocument()
  })

  it('on 422 shows a validation message and does not navigate', async () => {
    getMock.mockResolvedValue(makeDoc({ proposal: PROPOSAL }))
    confirmMock.mockRejectedValue(
      new ApiError(422, 'incomplete', { code: 'file_roles_incomplete' }),
    )
    renderPage()
    await clickSave()
    expect(await screen.findByText(/зайвий шлях/)).toBeInTheDocument()
    expect(navigateMock).not.toHaveBeenCalled()
  })

  it('prefills from a stale decision (decision 19)', async () => {
    getMock.mockResolvedValue(
      makeDoc({
        proposal: PROPOSAL,
        decision: {
          files: { 'src/app.ts': 'auxiliary' },
          tree_digest: 'old',
          decided_at: 't',
        },
      }),
    )
    renderPage()
    const appSelect = (await screen.findByLabelText(
      'Роль файла src/app.ts',
    )) as HTMLSelectElement
    expect(appSelect.value).toBe('auxiliary')
  })

  it('shows an error when the document has no proposal', async () => {
    getMock.mockResolvedValue(makeDoc(null))
    renderPage()
    expect(await screen.findByText(/немає пропозиції ролей/)).toBeInTheDocument()
  })

  it('renders the renamed third-role label «Несуттєвий для теми» (A-UI-1)', async () => {
    getMock.mockResolvedValue(makeDoc({ proposal: PROPOSAL }))
    renderPage()
    await screen.findByText('app.ts')
    expect(screen.getAllByText('Несуттєвий для теми').length).toBeGreaterThan(0)
    expect(screen.queryByText('Лише структура')).toBeNull()
  })

  it('shows the screen lead in roles-lead on proposal screen with key phrases', async () => {
    getMock.mockResolvedValue(makeDoc({ proposal: PROPOSAL }))
    renderPage()
    const lead = await screen.findByTestId('roles-lead')
    expect(lead).toHaveTextContent('розібрала проєкт автоматично')
    expect(lead).toHaveTextContent('Перегляньте перелік і виправте')
    expect(lead).toHaveTextContent('потрібно для розуміння теми заняття')
    expect(lead).toHaveTextContent('Рішення — за вами')
  })

  it('renders lead on repeat visit and omits it when proposal is absent', async () => {
    // Repeat visit: beforeEach already set seen flag via markRolesIntroSeen()
    getMock.mockResolvedValue(makeDoc({ proposal: PROPOSAL }))
    renderPage()
    expect(await screen.findByTestId('roles-lead')).toBeInTheDocument()

    // No proposal: shows error state and does not render roles-lead
    cleanup()
    getMock.mockResolvedValue(makeDoc(null))
    renderPage()
    expect(
      await screen.findByText(/немає пропозиції ролей|Пропозиція ролей відсутня/),
    ).toBeInTheDocument()
    expect(screen.queryByTestId('roles-lead')).toBeNull()
  })

  it('locks documentation-quoted UI labels on the confirm screen', async () => {
    getMock.mockResolvedValue(makeDoc({ proposal: PROPOSAL }))
    renderPage()
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ролі файлів матеріалу' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Навіщо це\?/ })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Підтвердити й обробити' }),
    ).toBeInTheDocument()
    expect(screen.getAllByRole('option', { name: 'Повний' }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('option', { name: 'Допоміжний' }).length).toBeGreaterThan(0)
    expect(
      screen.getAllByRole('option', { name: 'Несуттєвий для теми' }).length,
    ).toBeGreaterThan(0)
  })

  describe('educational block (A-UI-1)', () => {
    it('shows the block on the first visit', async () => {
      localStorage.clear() // undo beforeEach's "seen" flag → first visit
      getMock.mockResolvedValue(makeDoc({ proposal: PROPOSAL }))
      renderPage()
      const dialog = await screen.findByRole('dialog')
      expect(dialog).toHaveTextContent('Найкраща стратегія')
      expect(screen.getByText('Прочитав, зрозуміло')).toBeInTheDocument()
    })

    it('stops auto-showing after acknowledging, and the flag persists', async () => {
      localStorage.clear()
      getMock.mockResolvedValue(makeDoc({ proposal: PROPOSAL }))
      renderPage()
      fireEvent.click(await screen.findByText('Прочитав, зрозуміло'))
      await waitFor(() =>
        expect(screen.queryByText('Прочитав, зрозуміло')).toBeNull(),
      )
      // Remount: the persisted flag suppresses the first-visit modal.
      cleanup()
      renderPage()
      await screen.findByText('app.ts')
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('reopens via «Навіщо це?» without re-requiring acknowledgement', async () => {
      // beforeEach set the "seen" flag → no first-visit modal.
      getMock.mockResolvedValue(makeDoc({ proposal: PROPOSAL }))
      renderPage()
      await screen.findByText('app.ts')
      expect(screen.queryByRole('dialog')).toBeNull()
      fireEvent.click(screen.getByText('Навіщо це?'))
      const dialog = await screen.findByRole('dialog')
      expect(dialog).toHaveTextContent('Найкраща стратегія')
      // Voluntary reopen is dismissable, not acknowledge-gated.
      expect(screen.queryByText('Прочитав, зрозуміло')).toBeNull()
      expect(screen.getByText('Закрити')).toBeInTheDocument()
    })
  })
})

describe('ConfirmRolesPage — the price of the processing (place 5)', () => {
  const SAVE = 'Підтвердити й обробити'
  const UNPRICED =
    'Орієнтовну вартість цього матеріалу до обробки порахувати не вдалося.'

  beforeEach(() => {
    getMock.mockReset()
    confirmMock.mockReset()
    estimateMock.mockReset()
    localStorage.clear()
    markRolesIntroSeen()
    getMock.mockResolvedValue(makeDoc({ proposal: PROPOSAL }))
  })

  it('asks with the kind alone, for the node of the material', async () => {
    estimateMock.mockResolvedValue(CHARGING_OFF)
    renderPage()
    await screen.findByText('app.ts')
    await waitFor(() =>
      expect(estimateMock).toHaveBeenCalledExactlyOnceWith('node-1', { kind: 'code' }),
    )
  })

  it('while asked: the line, and the button waits', async () => {
    estimateMock.mockReturnValue(new Promise(() => {}))
    renderPage()
    expect(await screen.findByText('Рахуємо орієнтовну вартість…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: SAVE })).toBeDisabled()
  })

  it('1: charging off → nothing, and the confirmation runs', async () => {
    estimateMock.mockResolvedValue(CHARGING_OFF)
    confirmMock.mockResolvedValue(makeDoc({ proposal: PROPOSAL }))
    renderPage()
    const save = await screen.findByRole('button', { name: SAVE })
    await waitFor(() => expect(save).toBeEnabled())
    expect(screen.queryByText(/Орієнтовн/)).toBeNull()
    fireEvent.click(save)
    await waitFor(() => expect(confirmMock).toHaveBeenCalledTimes(1))
  })

  it('2: the request failed → its line, and the confirmation runs', async () => {
    estimateMock.mockRejectedValue(new TypeError('Failed to fetch'))
    confirmMock.mockResolvedValue(makeDoc({ proposal: PROPOSAL }))
    renderPage()
    expect(
      await screen.findByText('Орієнтовну вартість зараз порахувати не вдалося.'),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: SAVE }))
    await waitFor(() => expect(confirmMock).toHaveBeenCalledTimes(1))
  })

  it('3: charging on → the unpriced line, no price; the confirmation runs', async () => {
    estimateMock.mockResolvedValue({
      ...CHARGING_OFF,
      charging_enabled: true,
      available_units: 10,
    })
    confirmMock.mockResolvedValue(makeDoc({ proposal: PROPOSAL }))
    renderPage()
    expect(await screen.findByText(UNPRICED)).toBeInTheDocument()
    expect(screen.queryByText(/приблизно/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: SAVE }))
    await waitFor(() => expect(confirmMock).toHaveBeenCalledTimes(1))
  })
})
