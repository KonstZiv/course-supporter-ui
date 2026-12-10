import { describe, expect, it } from 'vitest'
import { signWordInText } from './signWordInText'

describe('signWordInText', () => {
  it.each([
    ['У кожній функції є docstring', 'кожн', 'кожній'],
    ['Each test passes', 'each', 'Each'],
    ['Does not print; no global state', 'no', 'no'],
    ['Працює без глобальних змінних', 'без', 'без'],
    ['Безпечно; не  менше трьох тестів', 'не менше', 'не менше'],
    ['будь-яка функція має тип', 'будь-як', 'будь-яка'],
    ['Усі тести проходять', 'усі', 'Усі'],
    ['allows all inputs', 'all', 'all'],
    ['Функція повертає площу', 'кожн', 'кожн'],
  ])('extracts sign word from %j for %j -> %j', (text, sign, expected) => {
    expect(signWordInText(text, sign)).toBe(expected)
  })
})
