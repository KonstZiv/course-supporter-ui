// Robust YouTube watch → embed conversion (Phase 6 / T4b, c2, corrective 4).
// Handles youtu.be/<id>, youtube.com/watch?v=<id>, /embed/<id>, /shorts/<id>,
// and a start timecode (?t= / ?start= / #t=, in seconds or 1h2m3s form).
// Returns null for anything it cannot parse → the caller falls back to a
// link-out (never an empty render).

function parseTimecode(t: string): number | null {
  if (/^\d+$/.test(t)) return parseInt(t, 10)
  const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/)
  if (!m || (m[1] === undefined && m[2] === undefined && m[3] === undefined)) {
    return null
  }
  const h = parseInt(m[1] ?? '0', 10)
  const min = parseInt(m[2] ?? '0', 10)
  const s = parseInt(m[3] ?? '0', 10)
  return h * 3600 + min * 60 + s
}

function parseStart(u: URL): number | null {
  const hashMatch = u.hash.match(/[#&]t=([^&]+)/)
  const t = u.searchParams.get('start') ?? u.searchParams.get('t') ?? hashMatch?.[1]
  return t ? parseTimecode(t) : null
}

export function youtubeEmbedUrl(raw: string): string | null {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return null
  }
  const host = u.hostname.replace(/^www\./, '')
  let id = ''
  if (host === 'youtu.be') {
    id = u.pathname.slice(1).split('/')[0] ?? ''
  } else if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com'
  ) {
    if (u.pathname === '/watch') {
      id = u.searchParams.get('v') ?? ''
    } else if (u.pathname.startsWith('/embed/')) {
      id = u.pathname.slice('/embed/'.length).split('/')[0] ?? ''
    } else if (u.pathname.startsWith('/shorts/')) {
      id = u.pathname.slice('/shorts/'.length).split('/')[0] ?? ''
    }
  }
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return null

  const start = parseStart(u)
  // Privacy-enhanced embed host (З1): mounted only after a click, see
  // YoutubeClickToPlay.tsx.
  const base = `https://www.youtube-nocookie.com/embed/${id}`
  return start !== null ? `${base}?start=${start}` : base
}

/**
 * The address of the player the student has started: it plays at once, speaks to
 * this page (``enablejsapi``, ``origin``) and offers no videos of others at the
 * end (``rel``). ``from`` — the second the student stopped at; without one it
 * starts where the author's link says.
 */
export function playerAddress(embedUrl: string, from: number | null): string {
  const url = new URL(embedUrl)
  url.searchParams.set('autoplay', '1')
  url.searchParams.set('rel', '0')
  url.searchParams.set('enablejsapi', '1')
  url.searchParams.set('origin', window.location.origin)
  if (from !== null) url.searchParams.set('start', String(Math.floor(from)))
  return url.toString()
}

/** What a page says to the player to be told of its state: the word of YouTube's own script. */
export const LISTENING = JSON.stringify({ event: 'listening', id: 1, channel: 'widget' })

const PAUSED = 2

/** What a message of the player says of the video: only what it does say, and only numbers. */
export function readPlayer(data: unknown): { seconds?: number; length?: number; paused: boolean } {
  let info: Record<string, unknown> | null | undefined
  try {
    info = (JSON.parse(String(data)) as { info?: typeof info } | null)?.info
  } catch {
    // Not a message of the player's state.
  }
  const number = (value: unknown) => (typeof value === 'number' ? value : undefined)
  return {
    seconds: number(info?.currentTime),
    length: number(info?.duration),
    paused: info?.playerState === PAUSED,
  }
}
