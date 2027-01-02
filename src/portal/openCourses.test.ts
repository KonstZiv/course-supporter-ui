import { describe, expect, it } from 'vitest'
import { PortalApiError } from './api/portalClient'
import {
  courseLanguageNames,
  emailLoginAddress,
  joinAddress,
  joinSentAddress,
  rateLimitedText,
  retryMinutes,
  signupFieldFailure,
  sourceTagFrom,
} from './openCourses'

const limited = (retryAfter: number | null) =>
  new PortalApiError(429, 'x', { detail: { code: 'rate_limited', details: 'x' } }, retryAfter)

describe('open courses: the words of a refusal', () => {
  it('a 429 waits whole minutes, rounded up', () => {
    expect(retryMinutes(limited(1))).toBe(1)
    expect(retryMinutes(limited(60))).toBe(1)
    expect(retryMinutes(limited(61))).toBe(2)
    expect(retryMinutes(limited(3600))).toBe(60)
    expect(retryMinutes(limited(null))).toBeNull()
    expect(retryMinutes(new PortalApiError(404, 'x', null, 30))).toBeNull()
  })

  it('says the minutes, and only them — no number of a limit', () => {
    expect(rateLimitedText('uk', limited(61))).toBe('Забагато спроб. Спробуйте через 2 хв.')
    expect(rateLimitedText('en', limited(61))).toBe('Too many attempts. Please try again in 2 min.')
    expect(rateLimitedText('uk', limited(null))).toBe('Забагато спроб. Спробуйте трохи згодом.')
  })

  describe('the reason the server names is said', () => {
    const over = (limit: unknown, retryAfter: number | null) =>
      new PortalApiError(429, 'x', { detail: { code: 'rate_limited', limit } }, retryAfter)

    it.each([
      [
        'course',
        'Сьогодні на цей курс надійшло дуже багато заявок, тож запис тимчасово призупинено. Спробуйте, будь ласка, через 14 год.',
        'This course has received a great many enrollment requests today, so enrollment is paused for now. Please try again in 14 h.',
      ],
      [
        'email',
        'На цю пошту сьогодні вже надіслано багато листів. Перевірте скриньку й теку «Спам»: там має бути лист із посиланням. Нову заявку можна подати через 14 год.',
        'Many emails have already been sent to this address today. Check your inbox and the Spam folder: the email with the link should be there. You can send a new request in 14 h.',
      ],
      [
        'network',
        'З вашої мережі надійшло забагато заявок поспіль. Так буває у спільній мережі або з мобільним інтернетом. Спробуйте через 14 год або з іншої мережі.',
        'Too many requests have come from your network in a row. This happens on a shared network or mobile internet. Try again in 14 h, or from another network.',
      ],
    ])('%s', (limit, uk, en) => {
      expect(rateLimitedText('uk', over(limit, 840 * 60))).toBe(uk)
      expect(rateLimitedText('en', over(limit, 840 * 60))).toBe(en)
    })

    it.each([
      [1, '1 хв', '1 min'],
      [60, '1 хв', '1 min'],
      [61, '2 хв', '2 min'],
      [90 * 60, '90 хв', '90 min'],
      [90 * 60 + 1, '2 год', '2 h'],
      [120 * 60, '2 год', '2 h'],
      [120 * 60 + 1, '3 год', '3 h'],
      [24 * 3600, '24 год', '24 h'],
    ])('%i seconds: «%s»', (seconds, uk, en) => {
      expect(rateLimitedText('uk', over('network', seconds))).toContain(`через ${uk} або`)
      expect(rateLimitedText('en', over('network', seconds))).toContain(`in ${en}, or`)
    })

    it.each([['tenant'], ['constructor'], [null], [3], [undefined]])(
      'one not known here (%s): the sentence there was',
      (limit) => {
        expect(rateLimitedText('uk', over(limit, 61))).toBe('Забагато спроб. Спробуйте через 2 хв.')
      },
    )

    it('no time to wait: none is made up', () => {
      expect(rateLimitedText('uk', over('course', null))).toBe('Забагато спроб. Спробуйте трохи згодом.')
    })
  })

  it('a 422 by its field: a weak password, an email, the rest', () => {
    const weak = new PortalApiError(422, 'x', { detail: 'Password must be at least 10 characters.' })
    const list = (field: string) =>
      new PortalApiError(422, 'x', { detail: [{ type: 'x', loc: ['body', field], msg: 'x' }] })
    expect(signupFieldFailure(weak)).toBe('weakPassword')
    expect(signupFieldFailure(list('password'))).toBe('weakPassword')
    expect(signupFieldFailure(list('email'))).toBe('invalidEmail')
    expect(signupFieldFailure(list('interface_language'))).toBe('invalidForm')
    expect(signupFieldFailure(new PortalApiError(409, 'x', null))).toBeNull()
  })
})

describe('open courses: names and addresses', () => {
  it('names the course languages in the language of the pages', () => {
    expect(courseLanguageNames('en', ['ukr', 'eng'])).toBe('Ukrainian, English')
    expect(courseLanguageNames('uk', ['ukr', 'eng'])).toBe('українська, англійська')
  })

  it('builds the addresses of the enrollment pages', () => {
    const T = '019eda80-67ea-7060-b4c4-9dc85761690e'
    expect(joinAddress(T, 'a/b')).toBe(`/${T}/join/a%2Fb`)
    expect(joinSentAddress(T, 'k', 's-1')).toBe(`/${T}/join/k/sent?signup=s-1`)
    expect(emailLoginAddress()).toBe('/login')
    expect(emailLoginAddress(`/${T}/join/k`)).toBe(`/login?next=%2F${T}%2Fjoin%2Fk`)
  })
})

describe('open courses: source tag', () => {
  it('accepts valid tags up to 40 chars and rejects invalid or missing ones', () => {
    const forty = 'a1_-'.repeat(10)
    expect(forty).toHaveLength(40)
    expect(sourceTagFrom('?src=fb-dec-ads')).toBe('fb-dec-ads')
    expect(sourceTagFrom('?src=a')).toBe('a')
    expect(sourceTagFrom(`?src=${forty}`)).toBe(forty)
    expect(sourceTagFrom(`?src=${'a'.repeat(41)}`)).toBeUndefined()
    expect(sourceTagFrom('?src=Bad%20Tag!')).toBeUndefined()
    expect(sourceTagFrom(`?src=${encodeURIComponent('реклама')}`)).toBeUndefined()
    expect(sourceTagFrom('?src=')).toBeUndefined()
    expect(sourceTagFrom('')).toBeUndefined()
    expect(sourceTagFrom('?other=value')).toBeUndefined()
  })
})
