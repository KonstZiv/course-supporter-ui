import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { PortalLoginPage } from './PortalLoginPage'
import { usePortalSession } from '../stores/session'
import { loginAddress, RECOVERY_EMAIL_SAVED } from '../signInReturn'
import { portalLogin, PortalApiError } from '../api/portalClient'

// Keep the real PortalApiError (the page's catch uses ``instanceof``); mock
// only the network call.
vi.mock('../api/portalClient', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../api/portalClient')>()
  return { ...actual, portalLogin: vi.fn() }
})

const TENANT_A = '019eda80-67ea-7060-b4c4-9dc85761690e'
const TENANT_B = '019edb00-0000-7000-8000-000000000002'
const mockedLogin = vi.mocked(portalLogin)

function BillingProbe() {
  const { search } = useLocation()
  return <div>BILLING PAGE {search}</div>
}

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/:tenantId/login" element={<PortalLoginPage />} />
        <Route path="/:tenantId/home" element={<div>HOME PAGE</div>} />
        <Route path="/:tenantId/billing" element={<BillingProbe />} />
      </Routes>
    </MemoryRouter>,
  )
}

function fillCredentials() {
  fireEvent.change(screen.getByLabelText('Логін'), {
    target: { value: 'olena' },
  })
  fireEvent.change(screen.getByLabelText('Пароль'), {
    target: { value: 'secret' },
  })
}

describe('PortalLoginPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    usePortalSession.getState().clear()
  })

  it('names the author of the course as the one who gave the login, and asks to keep the address', () => {
    // Stage 2b, 5.6: the course's author hands the logins out, not a teacher;
    // and this address is the way into the course's portal from anywhere.
    renderAt(`/${TENANT_A}/login`)
    expect(
      screen.getByText('Введіть логін і пароль, які надав автор курсу.'),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'Збережіть адресу цієї сторінки: за нею ви входите в портал курсу з будь-якого пристрою.',
      ),
    ).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/викладач/i)
  })

  it('shows the invalid-link page for a non-UUID tenant segment', () => {
    renderAt('/not-a-uuid/login')
    expect(
      screen.getByRole('heading', { level: 1, name: 'Навчальний портал Course Supporter' }),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('Логін')).not.toBeInTheDocument()
  })

  it('stores the session and navigates home on success', async () => {
    mockedLogin.mockResolvedValue({
      access_token: 'jwt-token',
      token_type: 'bearer',
      student_id: '019edaa5-1111-7000-8000-000000000001',
      display_name: 'Олена',
      interface_language: null,
    })
    renderAt(`/${TENANT_A}/login`)
    fillCredentials()
    fireEvent.click(screen.getByRole('button', { name: /увійти/i }))

    await waitFor(() => {
      expect(screen.getByText('HOME PAGE')).toBeInTheDocument()
    })
    expect(mockedLogin).toHaveBeenCalledWith({
      tenant_id: TENANT_A,
      login: 'olena',
      password: 'secret',
    })
    const session = usePortalSession.getState()
    expect(session.token).toBe('jwt-token')
    expect(session.tenantId).toBe(TENANT_A)
  })

  it('renders a generic error on 401 without storing a session', async () => {
    mockedLogin.mockRejectedValue(new PortalApiError(401, 'unauthorized'))
    renderAt(`/${TENANT_A}/login`)
    fillCredentials()
    fireEvent.click(screen.getByRole('button', { name: /увійти/i }))

    await waitFor(() => {
      expect(screen.getByText('Невірний логін або пароль.')).toBeInTheDocument()
    })
    expect(usePortalSession.getState().token).toBeNull()
  })

  it('shows the updating message on 503 with service_updating detail', async () => {
    mockedLogin.mockRejectedValue(
      new PortalApiError(503, 'service updating', { detail: 'service_updating' }),
    )
    renderAt(`/${TENANT_A}/login`)
    fillCredentials()
    fireEvent.click(screen.getByRole('button', { name: /увійти/i }))

    await waitFor(() => {
      expect(
        screen.getByText(
          'Ми саме встановлюємо оновлення сервісу, тому увійти поки не вийде — зазвичай це триває до 10 хвилин. З вашим паролем усе гаразд. Просимо вибачення за незручності!',
        ),
      ).toBeInTheDocument()
    })
    expect(usePortalSession.getState().token).toBeNull()
  })

  it('redirects to home when already signed in for this tenant', () => {
    usePortalSession.getState().setSession({
      token: 'jwt',
      tenantId: TENANT_A,
      studentId: '019edaa5-1111-7000-8000-000000000001',
      displayName: 'Олена',
    })
    renderAt(`/${TENANT_A}/login`)
    expect(screen.getByText('HOME PAGE')).toBeInTheDocument()
  })

  describe('the notice', () => {
    const NOTICE = 'Резервну пошту збережено. Для безпеки увійдіть знову.'

    function AddressProbe() {
      const { pathname, search } = useLocation()
      return <div data-testid="address">{pathname + search}</div>
    }

    function renderLogin(path: string) {
      render(
        <MemoryRouter initialEntries={[path]}>
          <AddressProbe />
          <Routes>
            <Route path="/:tenantId/login" element={<PortalLoginPage />} />
          </Routes>
        </MemoryRouter>,
      )
    }

    it('says why the sign-in is asked for, and leaves the address clean, next kept', async () => {
      const home = `/${TENANT_A}/home`
      renderLogin(loginAddress(TENANT_A, home, RECOVERY_EMAIL_SAVED))
      await waitFor(() =>
        expect(screen.getByTestId('address')).toHaveTextContent(
          loginAddress(TENANT_A, home),
        ),
      )
      expect(screen.getByTestId('address')).not.toHaveTextContent('notice')
      expect(screen.getByRole('status')).toHaveTextContent(NOTICE)
    })

    it.each(['', '?notice=anything'])('says nothing for "%s"', (query) => {
      renderLogin(`/${TENANT_A}/login${query}`)
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })
  })

  describe('the way back (next)', () => {
    const SUCCESS = {
      access_token: 'jwt-token',
      token_type: 'bearer',
      student_id: '019edaa5-1111-7000-8000-000000000001',
      display_name: 'Олена',
      interface_language: null,
    }
    const login = (next: string) =>
      `/${TENANT_A}/login?next=${encodeURIComponent(next)}`

    it('leads to next, a page of this tenant, after sign-in', async () => {
      mockedLogin.mockResolvedValue(SUCCESS)
      renderAt(login(`/${TENANT_A}/billing?checkout=abc`))
      fillCredentials()
      fireEvent.click(screen.getByRole('button', { name: /увійти/i }))
      expect(await screen.findByText('BILLING PAGE ?checkout=abc')).toBeInTheDocument()
    })

    it.each([
      ['another tenant', `/${TENANT_B}/billing`],
      ['a path with //', `/${TENANT_A}//evil.example`],
      ['another site', 'https://evil.example/'],
    ])('leads home for %s', async (_, next) => {
      mockedLogin.mockResolvedValue(SUCCESS)
      renderAt(login(next))
      fillCredentials()
      fireEvent.click(screen.getByRole('button', { name: /увійти/i }))
      expect(await screen.findByText('HOME PAGE')).toBeInTheDocument()
    })

    it('leads to next when already signed in for this tenant', () => {
      usePortalSession.getState().setSession({
        token: 'jwt',
        tenantId: TENANT_A,
        studentId: '019edaa5-1111-7000-8000-000000000001',
        displayName: 'Олена',
      })
      renderAt(login(`/${TENANT_A}/billing?checkout=abc`))
      expect(screen.getByText('BILLING PAGE ?checkout=abc')).toBeInTheDocument()
    })
  })
})
