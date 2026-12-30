import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'

// Г-1 §9.3: in English, no page of the portal shows a Cyrillic letter — the
// one exception is the name "Українська" in the language switcher. What the
// server sends (course titles, names, task texts) is Latin here, so the check
// sees only the portal's own words. The real router; its requests mocked.

const api = vi.hoisted(() => ({
  me: vi.fn(),
  courses: vi.fn(),
  courseMaterials: vi.fn(),
  material: vi.fn(),
  languages: vi.fn(),
  submissionPolicy: vi.fn(),
  estimateTask: vi.fn(),
  submissions: vi.fn(),
  submission: vi.fn(),
  billingTerms: vi.fn(),
  billingConsent: vi.fn(),
  billingCheckout: vi.fn(),
  billingBalance: vi.fn(),
  billingPackages: vi.fn(),
  billingStatement: vi.fn(),
  billingOutlook: vi.fn(),
  setInterfaceLanguage: vi.fn(),
  joinCard: vi.fn(),
  joinCourse: vi.fn(),
  loginByEmail: vi.fn(),
}))
vi.mock('./api/portalClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./api/portalClient')>()
  return { ...actual, portalLogin: vi.fn(), portalApi: { ...actual.portalApi, ...api } }
})

import { PortalApp } from './App'
import { PortalApiError } from './api/portalClient'
import { PortalLanguageProvider } from './components/PortalLanguageProvider'
import { usePortalLanguage } from './stores/language'
import { usePortalSession } from './stores/session'
import { resetPortalLanguages } from './languages'
import { resetSubmissionPolicy } from './submissionPolicy'

const T = '019eda80-67ea-7060-b4c4-9dc85761690e'
const CYRILLIC = /[Ѐ-ӿ]/
const UKRAINIAN_NAME = 'Українська'

function signIn() {
  usePortalSession.getState().setSession({
    token: 'jwt',
    tenantId: T,
    studentId: '019edaa5-1111-7000-8000-000000000001',
    displayName: 'Olena',
  })
}

function renderAt(path: string) {
  const router = createMemoryRouter([{ path: '*', element: <PortalApp /> }], {
    initialEntries: [path],
  })
  render(
    <PortalLanguageProvider>
      <RouterProvider router={router} />
    </PortalLanguageProvider>,
  )
}

/** Every Cyrillic word the page shows or reads out, but the switcher's "Українська". */
function cyrillicOnPage(): string[] {
  const texts: string[] = []
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    texts.push(node.textContent ?? '')
  }
  for (const element of document.body.querySelectorAll('*')) {
    for (const name of ['aria-label', 'title', 'placeholder', 'alt']) {
      const value = element.getAttribute(name)
      if (value) texts.push(value)
    }
  }
  return texts
    .map((text) => text.split(UKRAINIAN_NAME).join('').trim())
    .filter((text) => CYRILLIC.test(text))
}

const DOCUMENT = {
  kind: 'material' as const,
  order: 0,
  task_type: null as string | null,
  base: null,
  overlay: null,
  opened: false,
}

const PART_ONE = {
  id: 'n1',
  title: 'Part one',
  order: 0,
  default_language: null,
  documents: [
    { ...DOCUMENT, id: 't1', kind: 'task' as const, label: 'Task one', source_type: 'text', task_type: 'task' },
    { ...DOCUMENT, id: 'm1', label: 'Video one', source_type: 'video', purpose: 'lecture_video', duration_sec: 725, opened: true },
    { ...DOCUMENT, id: 't2', kind: 'task' as const, label: 'Test one', source_type: 'text', task_type: 'test', purpose: 'lesson_test', question_count: 12, pass_threshold: 80 },
    { ...DOCUMENT, id: 't3', kind: 'task' as const, label: 'Project one', source_type: 'text', task_type: 'project' },
    { ...DOCUMENT, id: 'm2', label: 'Slides one', source_type: 'presentation', purpose: 'notes', slide_count: 23 },
    { ...DOCUMENT, id: 'm3', label: 'Page one', source_type: 'web' },
  ],
  children: [],
}

const TREE = {
  id: 'r',
  title: 'Demo course',
  order: 0,
  default_language: 'eng',
  documents: [],
  children: [
    PART_ONE,
    { id: 'n2', title: 'Part two', order: 1, default_language: null, documents: [], children: [] },
  ],
}

const POLICY_ENTRY = { max_bytes: 10 * 1024 * 1024, accept: ['.py', '.zip'], archive_only: false }

beforeEach(() => {
  localStorage.clear()
  window.scrollTo = vi.fn() as typeof window.scrollTo
  usePortalSession.getState().clear()
  usePortalLanguage.setState({ language: 'en', picked: false, syncedToken: null })
  resetPortalLanguages()
  resetSubmissionPolicy()
  for (const mock of Object.values(api)) mock.mockReset()
  api.me.mockResolvedValue({
    student_id: 's',
    tenant_id: T,
    login: 'olena',
    display_name: 'Olena',
    recovery_email: 'olena@example.com',
    recovery_email_confirmed: false,
    preferred_language: null,
    interface_language: 'eng',
  })
  api.courses.mockResolvedValue([{ id: 'r', title: 'Demo course' }])
  api.courseMaterials.mockResolvedValue(TREE)
  api.material.mockResolvedValue({ kind: 'external', url: 'https://example.com/t', slide_urls: null })
  api.languages.mockResolvedValue({
    items: [
      { code: 'eng', name_en: 'English', name_native: 'English' },
      { code: 'deu', name_en: 'German', name_native: 'Deutsch' },
    ],
    total: 2,
  })
  api.submissionPolicy.mockResolvedValue({
    policies: { test: POLICY_ENTRY, short_task: POLICY_ENTRY, task: POLICY_ENTRY, project: POLICY_ENTRY },
  })
  api.estimateTask.mockResolvedValue({
    price_units: 12,
    available_units: 300,
    enough: true,
    missing_units: 0,
    charging_enabled: true,
    basis: 'typical',
    paid_by: 'self',
  })
  api.submissions.mockResolvedValue([])
  api.billingTerms.mockResolvedValue({
    terms_version: '2026-10-01',
    consent_required: true,
    consented_at: null,
  })
  api.billingBalance.mockResolvedValue({
    balance: 300,
    reserved: 12,
    held: 0,
    available: 288,
    difference: 0,
    next_expiry: { units: 300, expires_on: '2027-04-01' },
  })
  api.billingPackages.mockResolvedValue({
    packages: [{ id: 'units-500', units: 500, validity_months: 6, prices_minor: { EUR: 900 } }],
    purchase: { open: true, reason: null },
  })
  api.billingStatement.mockResolvedValue({
    items: [
      {
        at: '2026-10-02T10:00:00Z',
        kind: 'purchase',
        affects_balance: true,
        units: 300,
        balance_after: 300,
        action: null,
      },
    ],
    next_cursor: null,
  })
  api.joinCard.mockResolvedValue({
    course_id: 'r',
    course_title: 'Demo course',
    author_name: 'Demo school',
    languages: ['eng', 'ukr'],
    terms_version: '2027-01-15',
  })
  api.joinCourse.mockRejectedValue(
    new PortalApiError(409, 'x', { detail: { code: 'email_confirmation_required', details: 'x' } }),
  )
  api.loginByEmail.mockResolvedValue({
    choose: [
      { tenant_id: T, tenant_name: 'Demo school', login: 'olena' },
      { tenant_id: '019edb00-0000-7000-8000-000000000002', tenant_name: 'Other school', login: 'olena' },
    ],
  })
  api.billingOutlook.mockResolvedValue({
    reviews_left: 3,
    warning: 'low',
    expiring_soon: { units: 300, expires_on: '2027-04-01' },
    paid_by: 'self',
    charging_enabled: true,
  })
})

async function expectNoCyrillic() {
  await waitFor(() => expect(screen.queryByText(/Loading|Calculating/)).not.toBeInTheDocument())
  expect(cyrillicOnPage()).toEqual([])
  expect(document.documentElement.lang).toBe('en')
  expect(document.title).toBe('Student portal')
}

describe('the portal in English shows no Cyrillic', () => {
  it('sign-in', async () => {
    renderAt(`/${T}/login`)
    await screen.findByRole('heading', { name: 'Sign in' })
    await expectNoCyrillic()
  })

  it('forgot password', async () => {
    renderAt(`/${T}/forgot-password`)
    await screen.findByRole('heading', { name: 'Password recovery' })
    await expectNoCyrillic()
  })

  it('new password', async () => {
    renderAt(`/${T}/reset-password?token=abc`)
    await screen.findByRole('heading', { name: 'New password' })
    await expectNoCyrillic()
  })

  it('email confirmation', async () => {
    renderAt(`/${T}/confirm-email?token=abc`)
    await screen.findByRole('heading', { name: 'Email confirmation' })
    await expectNoCyrillic()
  })

  it('enrollment by a course link, with the marks to confirm', async () => {
    renderAt(`/${T}/join/k3y`)
    await screen.findByRole('heading', { name: 'Demo course' })
    expect(screen.getByText('Before you join the course, please confirm:')).toBeInTheDocument()
    expect(screen.getByText('Course languages: English, Ukrainian')).toBeInTheDocument()
    await expectNoCyrillic()
  })

  it('a course link that leads nowhere', async () => {
    api.joinCard.mockRejectedValue(
      new PortalApiError(404, 'x', { detail: { code: 'course_not_found', details: 'x' } }),
    )
    renderAt(`/${T}/join/k3y`)
    await screen.findByText(
      'The enrollment link is invalid or enrollment is closed. Ask the author for a new link.',
    )
    await expectNoCyrillic()
  })

  it('joining with a session, when the email is not confirmed', async () => {
    signIn()
    renderAt(`/${T}/join/k3y`)
    await screen.findByRole('heading', { name: 'Demo course' })
    fireEvent.click(screen.getByLabelText('I am 18 or older.'))
    fireEvent.click(screen.getByRole('checkbox', { name: /I have read and accept/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Join the course' }))
    await screen.findByText(/you need a confirmed email/)
    await expectNoCyrillic()
  })

  it('confirm your email', async () => {
    renderAt(`/${T}/join/k3y/sent?signup=019edc00-0000-7000-8000-0000000000aa`)
    await screen.findByRole('heading', { name: 'Confirm your email' })
    await screen.findByText(/You can send the email again in/)
    await expectNoCyrillic()
  })

  it('the confirm link', async () => {
    renderAt(`/${T}/join/confirm?token=abc`)
    await screen.findByRole('heading', { name: 'Email confirmation' })
    await expectNoCyrillic()
  })

  it('sign-in by email, and the choice of a login', async () => {
    renderAt('/login')
    await screen.findByRole('heading', { name: 'Sign in with email' })
    await expectNoCyrillic()
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'olena@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret-pass' } })
    fireEvent.click(screen.getByRole('button', { name: /^Sign in/ }))
    await screen.findByRole('heading', { name: 'Choose where to sign in' })
    await expectNoCyrillic()
  })

  it('a link that is not a portal page', async () => {
    renderAt('/nothing-here')
    await screen.findByRole('heading', { name: 'Course Supporter student portal' })
    await expectNoCyrillic()
  })

  it('my courses', async () => {
    signIn()
    renderAt(`/${T}/home`)
    await screen.findByText('Demo course')
    await screen.findByText('Backup email')
    await expectNoCyrillic()
  })

  it('a course page with the materials of a lesson open', async () => {
    signIn()
    renderAt(`/${T}/courses/r`)
    fireEvent.click(await screen.findByRole('button', { name: 'Part one 6 steps' }))
    expect(screen.getByRole('link', { name: /Task one/ })).toBeInTheDocument()
    expect(screen.getByText('This lesson is still being prepared.')).toBeInTheDocument()
    await expectNoCyrillic()
  })

  it('a lesson page on an assignment', async () => {
    signIn()
    renderAt(`/${T}/courses/r/lessons/n1/t1`)
    await screen.findByRole('heading', { name: 'Submit your work' })
    await screen.findByRole('option', { name: 'Deutsch' })
    await screen.findByText(/Reviewing this assignment costs about/)
    expect(screen.getByText('Step 1 of 6. Homework')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Demo course, all lessons' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Next: lesson video' })).toBeInTheDocument()
    await expectNoCyrillic()
  })

  it('the words a phone adds to a lesson, the list of steps open', async () => {
    // jsdom has <dialog> without its methods.
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true
    }
    Element.prototype.scrollIntoView = vi.fn()
    signIn()
    renderAt(`/${T}/courses/r/lessons/n1/t1`)
    await screen.findByText(
      'This task is easier to do on a computer. Sign in to the portal there, ' +
        'and it will be waiting for you at the same step.',
    )
    fireEvent.click(screen.getByRole('button', { name: 'All 6 lesson steps' }))
    const list = within(await screen.findByRole('dialog', { name: 'Lesson steps' }))
    expect(list.getByRole('button', { name: 'Close the list of steps' })).toBeInTheDocument()
    expect(list.getByText('1 of 6 steps done')).toBeInTheDocument()
    expect(list.getByText('opened')).toBeInTheDocument()
    expect(list.getByText('Lesson video, 12 min')).toBeInTheDocument()
    expect(list.getByText('Lesson test, 12 questions')).toBeInTheDocument()
    expect(list.getByText('Notes, 23 slides')).toBeInTheDocument()
    expect(list.getByText('To pass the test, you need to score 80 out of 100.')).toBeInTheDocument()
    await expectNoCyrillic()
  })

  it.each([
    [{ threshold: 80, required_unmet: false }, 'You need 80 to pass. Fix the remarks and submit again.'],
    [{ threshold: 80, required_unmet: true }, 'A required part of the task is not done. Fix it and submit again.'],
    [null, 'Fix the remarks and submit again.'],
  ])('the parts of an assignment on a phone, its work not passed (%j)', async (pass_rule, words) => {
    const verdict = { passed: false, correctness: 'incorrect', pass_rule }
    const presentation = { state: 'reviewed', reason_code: null }
    const overlay = { presentation, last: { score: 72, verdict }, best: null }
    const documents = PART_ONE.documents.map((d) => (d.id === 't1' ? { ...d, overlay } : d))
    api.courseMaterials.mockResolvedValue({ ...TREE, children: [{ ...PART_ONE, documents }] })
    const row = {
      id: 's1',
      presentation,
      score: 72,
      verdict,
      created_at: '2026-12-28T10:00:00Z',
      original_filename: 'main.py',
      rejection: null,
      not_opened: [],
      recovered_encoding: null,
      attempt_no: 1,
    }
    api.submissions.mockResolvedValue([row])
    api.submission.mockResolvedValue({
      ...row,
      review_markdown: 'Good start.',
      structure: null,
      delta: null,
      own_feedback: null,
    })
    const width = window.innerWidth
    window.innerWidth = 390
    signIn()
    renderAt(`/${T}/courses/r/lessons/n1/t1`)
    await screen.findByText('Not passed yet: 72 out of 100')
    expect(screen.getByText(words)).toBeInTheDocument()
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Task',
      'Submit',
      'Remarks',
    ])
    expect(screen.getByText('Submit again')).toBeInTheDocument()
    expect(screen.getByText('Send for review')).toBeInTheDocument()
    await screen.findByText('Good start.')
    await expectNoCyrillic()
    window.innerWidth = width
  })

  it('the first step of a course, with the hint for a newcomer', async () => {
    signIn()
    renderAt(`/${T}/courses/r/lessons/n1`)
    await screen.findByText(/^Go through the steps in order:/)
    await expectNoCyrillic()
  })

  it('units, with the consent window open', async () => {
    signIn()
    renderAt(`/${T}/billing`)
    fireEvent.click(await screen.findByRole('button', { name: 'Buy' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Before your first purchase, please confirm:')).toBeInTheDocument()
    await screen.findByText('Unit history')
    await expectNoCyrillic()
  })
})
