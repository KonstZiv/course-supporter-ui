import { useEffect, useRef, useState } from 'react'
import { clsx } from 'clsx'
import { useT } from '../../i18n/LanguageContext'
import { Play } from 'lucide-react'
import { useWatched } from '../hooks/useWatched'
import { LISTENING, playerAddress, readPlayer } from './youtube'

// Click-to-play YouTube embed (privacy, З1). Until the student presses the
// button nothing is loaded from YouTube or Google: no iframe, no thumbnail,
// no preconnect — only an own button and a note on what the click does. The
// click mounts the iframe (youtube-nocookie.com, address built by youtube.ts)
// with autoplay, so one click is enough. The parent passes key={embedUrl}, so
// a different video starts unloaded again.
//
// Where the student is in the video the player says itself, by messages, once it
// is asked to; no script of YouTube's comes onto the page for that. A player that
// says nothing is no error: there is just no place to go on from next time. Where
// there is one, it is said before the video plays, with a way to begin anew.

const FRAME = 'w-full h-full'
const ON_PAGE = 'rounded-2xl border border-canvas-dark bg-white max-lg:rounded-none max-lg:border-x-0'

/** The player is asked for its messages again until it answers, this often and so many times. */
const ASK_EVERY = 500
const ASK_TIMES = 20

/** A second of a video as its player shows it: 4:12, 1:04:12. */
function clock(seconds: number): string {
  const [h, m, s] = [seconds / 3600, (seconds / 60) % 60, seconds % 60].map(Math.floor)
  const two = (n?: number) => String(n).padStart(2, '0')
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
}

export function YoutubeClickToPlay({
  embedUrl,
  title,
  materialId,
  full = false,
}: {
  embedUrl: string
  title: string
  materialId: string
  /** Over the whole screen: as large as the place it is given, on a dark ground. */
  full?: boolean
}) {
  // Made once, at the click: another address would load the video anew.
  const [address, setAddress] = useState<string | null>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const asking = useRef<number | undefined>(undefined)
  const watched = useWatched(materialId)
  const t = useT()

  useEffect(() => {
    if (address === null) return
    const { origin } = new URL(address)
    let length = 0
    const hear = (e: MessageEvent) => {
      if (e.origin !== origin || e.source !== frame.current?.contentWindow) return
      window.clearInterval(asking.current)
      const told = readPlayer(e.data)
      length = told.length ?? length
      if (told.seconds !== undefined) watched.at(told.seconds, length)
      if (told.paused) watched.keep()
    }
    window.addEventListener('message', hear)
    return () => {
      window.removeEventListener('message', hear)
      window.clearInterval(asking.current)
    }
  }, [address, watched])

  const ask = () => {
    window.clearInterval(asking.current)
    let left = ASK_TIMES
    asking.current = window.setInterval(() => {
      if (left-- <= 0) window.clearInterval(asking.current)
      else frame.current?.contentWindow?.postMessage(LISTENING, new URL(embedUrl).origin)
    }, ASK_EVERY)
  }

  const play = () => setAddress(playerAddress(embedUrl, watched.from()))
  const from = address === null ? watched.from() : null

  return (
    <div className={full ? 'h-full' : 'aspect-video max-lg:max-h-[inherit]'}>
      {address !== null ? (
        <iframe
          ref={frame}
          src={address}
          title={title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
          onLoad={ask}
          className={clsx(FRAME, !full && ON_PAGE)}
        />
      ) : (
        <div
          className={clsx(
            FRAME,
            !full && ON_PAGE,
            'flex flex-col items-center justify-center p-4 text-center',
            // On the narrowest phone all of it only just fits.
            from === null ? 'gap-3' : 'gap-1 sm:gap-3',
          )}
        >
          <button
            type="button"
            className={full ? 'btn bg-white text-navy' : 'btn-primary'}
            aria-label={t('portal.youtube.playLabel', { title })}
            onClick={play}
          >
            <Play size={16} />
            {t('portal.youtube.play')}
          </button>
          {from !== null && (
            <div className="flex flex-wrap items-center justify-center gap-x-3 text-sm">
              <p>{t('portal.youtube.continues', { time: clock(from) })}</p>
              <button
                type="button"
                className={clsx('min-h-11 font-bold underline', !full && 'text-navy')}
                onClick={() => {
                  watched.forget()
                  play()
                }}
              >
                {t('portal.youtube.fromStart')}
              </button>
            </div>
          )}
          <p className={clsx('text-sm max-w-md', full ? 'text-white/80' : 'text-ink-light')}>
            {t('portal.youtube.notice')}
          </p>
        </div>
      )}
    </div>
  )
}
