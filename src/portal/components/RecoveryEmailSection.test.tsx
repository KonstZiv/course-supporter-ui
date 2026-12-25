import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { RecoveryEmailSection } from './RecoveryEmailSection'
import { portalApi, PortalApiError } from '../api/portalClient'
import type { PortalMe } from '../types'
import { RECOVERY_EMAIL_SAVED } from '../signInReturn'

vi.mock('../api/portalClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/portalClient')>()
  return {
    ...actual,
    portalApi: { ...actual.portalApi, me: vi.fn(), setRecoveryEmail: vi.fn() },
  }
})

const mockedMe = vi.mocked(portalApi.me)
const mockedSet = vi.mocked(portalApi.setRecoveryEmail)

function meWith(over: Partial<PortalMe>): PortalMe {
  return {
    student_id: 's1',
    tenant_id: 't1',
    login: 'olena',
    display_name: 'Олена',
    recovery_email: null,
    recovery_email_confirmed: false,
    preferred_language: null,
    interface_language: null,
    ...over,
  }
}

const SAVED = { recovery_email: 'new@x.com', recovery_email_confirmed: false }

const passwordField = () => screen.queryByLabelText('Поточний пароль')

function save(email: string, password?: string) {
  fireEvent.change(screen.getByLabelText('Пошта'), { target: { value: email } })
  if (password !== undefined) {
    fireEvent.change(passwordField()!, { target: { value: password } })
  }
  fireEvent.click(screen.getByRole('button', { name: 'Зберегти' }))
}

describe('RecoveryEmailSection', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('renders the none state with an add button', async () => {
    mockedMe.mockResolvedValue(meWith({ recovery_email: null }))
    render(<RecoveryEmailSection />)
    await waitFor(() => {
      expect(screen.getByText('Резервну пошту не налаштовано.')).toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: 'Додати пошту' })).toBeInTheDocument()
  })

  it('renders the pending state with change + resend', async () => {
    mockedMe.mockResolvedValue(
      meWith({ recovery_email: 'a@b.com', recovery_email_confirmed: false }),
    )
    render(<RecoveryEmailSection />)
    await waitFor(() => {
      expect(screen.getByText('a@b.com')).toBeInTheDocument()
    })
    expect(screen.getByText(/очікує підтвердження/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Змінити' })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Надіслати лист повторно' }),
    ).toBeInTheDocument()
  })

  it('renders the confirmed state without a resend button', async () => {
    mockedMe.mockResolvedValue(
      meWith({ recovery_email: 'a@b.com', recovery_email_confirmed: true }),
    )
    render(<RecoveryEmailSection />)
    await waitFor(() => {
      expect(screen.getByText('Підтверджено.')).toBeInTheDocument()
    })
    expect(
      screen.queryByRole('button', { name: 'Надіслати лист повторно' }),
    ).not.toBeInTheDocument()
  })

  it('adds an email → POSTs it with the password; a session that goes on shows the pending state', async () => {
    // The server before this contract: the password is an extra field to it
    // and the session stays.
    mockedMe
      .mockResolvedValueOnce(meWith({ recovery_email: null }))
      .mockResolvedValue(meWith({ recovery_email: 'new@x.com' }))
    mockedSet.mockResolvedValue(SAVED)
    render(<RecoveryEmailSection />)
    fireEvent.click(await screen.findByRole('button', { name: 'Додати пошту' }))
    expect(passwordField()).toBeInTheDocument()
    save('new@x.com', ' my password ')

    expect(await screen.findByText('new@x.com')).toBeInTheDocument()
    expect(mockedSet).toHaveBeenCalledWith({
      email: 'new@x.com',
      current_password: ' my password ',
    })
    expect(screen.getByText(/очікує підтвердження/i)).toBeInTheDocument()
    expect(passwordField()).not.toBeInTheDocument()
  })

  describe('another address', () => {
    async function openChange() {
      mockedMe.mockResolvedValueOnce(
        meWith({ recovery_email: 'a@b.com', recovery_email_confirmed: true }),
      )
      render(<RecoveryEmailSection />)
      fireEvent.click(await screen.findByRole('button', { name: 'Змінити' }))
    }

    it('asks for the password once the address differs from the stored one', async () => {
      await openChange()
      expect(passwordField()).not.toBeInTheDocument()
      fireEvent.change(screen.getByLabelText('Пошта'), { target: { value: 'new@x.com' } })
      expect(passwordField()).toHaveAttribute('type', 'password')
      expect(passwordField()).toHaveAttribute('autocomplete', 'current-password')
      fireEvent.change(screen.getByLabelText('Пошта'), { target: { value: ' a@b.com ' } })
      expect(passwordField()).not.toBeInTheDocument()
    })

    it('the stored address saved again goes without a password, even one typed before', async () => {
      await openChange()
      fireEvent.change(screen.getByLabelText('Пошта'), { target: { value: 'new@x.com' } })
      fireEvent.change(passwordField()!, { target: { value: 'secret' } })
      mockedSet.mockResolvedValue({ recovery_email: 'a@b.com', recovery_email_confirmed: true })
      save('a@b.com')
      expect(await screen.findByText('Підтверджено.')).toBeInTheDocument()
      expect(mockedSet).toHaveBeenCalledWith({ email: 'a@b.com' })
      // The session goes on: nothing to ask the server about.
      expect(mockedMe).toHaveBeenCalledTimes(1)
    })

    it('without a password: says so at the field, sends nothing', async () => {
      await openChange()
      save('new@x.com')
      expect(passwordField()).toHaveAccessibleDescription(
        'Введіть поточний пароль: без нього адресу змінити не можна.',
      )
      expect(mockedSet).not.toHaveBeenCalled()
    })

    it.each([
      ['current_password_required', 'Введіть поточний пароль: без нього адресу змінити не можна.'],
      ['current_password_wrong', 'Пароль неправильний. Перевірте його й спробуйте ще раз.'],
    ])('403 %s: says so at the field, the form stays', async (code, text) => {
      await openChange()
      mockedSet.mockRejectedValue(
        new PortalApiError(403, 'forbidden', { detail: { code, details: 'English words.' } }),
      )
      save('new@x.com', 'wrong')
      await waitFor(() => expect(passwordField()).toHaveAccessibleDescription(text))
      expect(passwordField()).toBeInvalid()
      expect(screen.getByLabelText('Пошта')).toHaveValue('new@x.com')
      expect(screen.getByRole('button', { name: 'Зберегти' })).toBeEnabled()
      expect(screen.queryByText('Не вдалося зʼєднатися із сервером.')).not.toBeInTheDocument()
    })

    it('429: too many attempts, the form stays', async () => {
      await openChange()
      mockedSet.mockRejectedValue(new PortalApiError(429, 'too many', { detail: 'Too many' }, 42))
      save('new@x.com', 'wrong')
      expect(
        await screen.findByText('Забагато спроб. Спробуйте за хвилину.'),
      ).toBeInTheDocument()
      expect(passwordField()).toBeInTheDocument()
    })

    it('saved and the session over: asks the server with the notice, shows no failure', async () => {
      await openChange()
      mockedSet.mockResolvedValue(SAVED)
      mockedMe.mockRejectedValue(new PortalApiError(401, 'Portal session expired'))
      save('new@x.com', 'secret')
      await waitFor(() => expect(mockedMe).toHaveBeenLastCalledWith(RECOVERY_EMAIL_SAVED))
      await waitFor(() => expect(screen.getByRole('button', { name: 'Зберегти' })).toBeEnabled())
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.queryByText('Не вдалося зʼєднатися із сервером.')).not.toBeInTheDocument()
    })

    it('saved, but the session could not be asked about: shows the saved address', async () => {
      await openChange()
      mockedSet.mockResolvedValue(SAVED)
      mockedMe.mockRejectedValue(new PortalApiError(500, 'boom'))
      save('new@x.com', 'secret')
      expect(await screen.findByText('new@x.com')).toBeInTheDocument()
      expect(screen.getByText(/очікує підтвердження/i)).toBeInTheDocument()
    })

    it('a session over before the request shows no network failure', async () => {
      await openChange()
      mockedSet.mockRejectedValue(new PortalApiError(401, 'Portal session expired'))
      save('new@x.com', 'secret')
      await waitFor(() => expect(mockedSet).toHaveBeenCalled())
      await waitFor(() => expect(screen.getByRole('button', { name: 'Зберегти' })).toBeEnabled())
      expect(screen.queryByText('Не вдалося зʼєднатися із сервером.')).not.toBeInTheDocument()
    })
  })

  it('rejects a malformed email client-side without POSTing', async () => {
    mockedMe.mockResolvedValue(meWith({ recovery_email: null }))
    render(<RecoveryEmailSection />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Додати пошту' })).toBeInTheDocument(),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Додати пошту' }))
    fireEvent.change(screen.getByLabelText('Пошта'), {
      target: { value: 'not-an-email' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Зберегти' }))

    expect(screen.getByText('Вкажіть коректну адресу пошти.')).toBeInTheDocument()
    expect(mockedSet).not.toHaveBeenCalled()
  })

  it('resends the confirm link for the current email', async () => {
    mockedMe.mockResolvedValue(
      meWith({ recovery_email: 'a@b.com', recovery_email_confirmed: false }),
    )
    mockedSet.mockResolvedValue({
      recovery_email: 'a@b.com',
      recovery_email_confirmed: false,
    })
    render(<RecoveryEmailSection />)
    await waitFor(() => expect(screen.getByText('a@b.com')).toBeInTheDocument())
    fireEvent.click(
      screen.getByRole('button', { name: 'Надіслати лист повторно' }),
    )
    await waitFor(() =>
      expect(screen.getByText('Лист надіслано повторно.')).toBeInTheDocument(),
    )
    expect(mockedSet).toHaveBeenCalledWith({ email: 'a@b.com' })
    expect(passwordField()).not.toBeInTheDocument()
  })

  it('surfaces a network error on resend failure, keeping pending + buttons', async () => {
    mockedMe.mockResolvedValue(
      meWith({ recovery_email: 'a@b.com', recovery_email_confirmed: false }),
    )
    mockedSet.mockRejectedValue(new PortalApiError(500, 'boom'))
    render(<RecoveryEmailSection />)
    await waitFor(() => expect(screen.getByText('a@b.com')).toBeInTheDocument())
    fireEvent.click(
      screen.getByRole('button', { name: 'Надіслати лист повторно' }),
    )
    await waitFor(() =>
      expect(
        screen.getByText('Не вдалося зʼєднатися із сервером.'),
      ).toBeInTheDocument(),
    )
    // Pending state and the affordances remain live.
    expect(screen.getByText(/очікує підтвердження/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Змінити' })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Надіслати лист повторно' }),
    ).toBeInTheDocument()
  })

  it('shows a soft load error when /me fails (non-401)', async () => {
    mockedMe.mockRejectedValue(new PortalApiError(500, 'boom'))
    render(<RecoveryEmailSection />)
    await waitFor(() => {
      expect(
        screen.getByText('Не вдалося завантажити стан резервної пошти.'),
      ).toBeInTheDocument()
    })
  })
})
