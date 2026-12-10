const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Returns the sign word or phrase from the author's text as written
 * (preserving case and word ending), or the sign itself if not found.
 */
export function signWordInText(text: string, sign: string): string {
  const trimmed = sign.trim()
  if (!trimmed) return ''
  const body = trimmed.split(/\s+/).map(esc).join('\\s+')
  const start = '(?<![\\p{L}\\p{N}_])'
  const whole = new RegExp(start + body + '(?![\\p{L}\\p{N}_])', 'iu').exec(text)
  const found =
    whole ?? new RegExp(start + body + '[\\p{L}\\p{N}_]*', 'iu').exec(text)
  return found ? found[0].replace(/\s+/g, ' ') : trimmed
}
