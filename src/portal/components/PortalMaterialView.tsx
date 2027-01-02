import { useEffect, useState, type ComponentProps, type ReactNode } from 'react'
import { Download, ExternalLink } from 'lucide-react'
import { clsx } from 'clsx'
import type { PortalMaterialItem, PortalMediaResponse } from '../types'
import type { FullScreen } from '../hooks/useFullScreen'
import { READ_LIMIT } from '../api/portalClient'
import { kindOf, purposeOf } from '../purpose'
import { Loading } from './Loading'
import { MarkdownContent } from './MarkdownContent'
import { MaterialFrame } from './MaterialFrame'
import { MediaFile } from './MediaFile'
import { SlidesCarousel } from './SlidesCarousel'
import { YoutubeClickToPlay } from './YoutubeClickToPlay'
import { youtubeEmbedUrl } from './youtube'
import { useT } from '../../i18n/LanguageContext'

// Renders a loaded media descriptor originals-only (Phase 6 / T4b, c2).
//
// The render is a TOTAL function of (kind × source_type) (corrective 1): every
// branch yields something, and a guaranteed "Відкрити / Завантажити" affordance
// backs the inline render so a failed <video>/<iframe>/<img> is never an empty
// step (corrective 2). ``item.source_type`` comes from the tree item because
// the media descriptor is source_type-blind (probe B) — it carries only
// ``kind`` + ``url`` / ``slide_urls``.
//
// Text-family file branches select by an extension allowlist over the signed
// key's path (``extOf``; ratify Р1/Р2, крок Б): pdf → built-in viewer, md/
// markdown → rendered Markdown, txt/html/htm → sandboxed iframe, anything else
// (docx and any future extension) → an honest no-preview notice.

// On a phone the video of a video step stands above the step's name, from edge
// to edge of the screen (``LessonStep``: a flex column there, whose margins
// these undo), and no higher than the screen between the lesson's name and the
// way on: a phone on its side shows it whole.
export const VIDEO_FIRST =
  'max-lg:order-first max-lg:-mx-5 max-lg:-mt-5 max-lg:mb-5 max-lg:max-h-[calc(100dvh-8.5rem)]'

function OpenLink({ url, primary }: { url: string; primary?: boolean }) {
  const t = useT()
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={`${primary ? 'btn-primary' : 'btn-secondary btn-sm'} mt-3 inline-flex self-start`}
    >
      {t('portal.material.open')}
      <ExternalLink size={primary ? 16 : 14} />
    </a>
  )
}

function Unrenderable() {
  const t = useT()
  return <p className="text-ink-muted py-8 text-center">{t('portal.material.unrenderable')}</p>
}

// Format signal (ratify Р1): the extension in the signed key's path (the path
// precedes the query string) — the mechanism the pdf branch already used, now
// the single signal for every text-family branch. Exported for a unit test.
// For a name without a dot it returns the full lower-cased name (matches no
// allowlist extension → the no-preview branch); empty only for a trailing-slash
// path (post-ratified clarification 2026-08-24, step-b/TASK.md).
// eslint-disable-next-line react-refresh/only-export-components -- extOf експортовано лише для юніт-тестів (TASK кроку Б)
export const extOf = (url: string): string =>
  ((url.split('?')[0] ?? '').split('/').pop() ?? '').split('.').pop()?.toLowerCase() ?? ''

// A .md material rendered as formatted Markdown (student-path step Б, ratify Р6):
// the client fetches the signed URL's text (CORS opened by the portalMediaFetch
// B2 rule) and renders it through the shared MarkdownContent (GFM + mermaid). A
// guaranteed "Відкрити / Завантажити" affordance backs it (corrective 2). The
// frame comes with the text: without one there is nothing to open wide.
function MarkdownMaterial({
  url,
  framed,
  onBroken,
}: {
  url: string
  framed: Framed
  onBroken?: (broken: boolean) => void
}) {
  const t = useT()
  const [state, setState] = useState<
    | { status: 'loading' }
    | { status: 'ready'; text: string }
    | { status: 'error' }
  >({ status: 'loading' })

  useEffect(() => {
    const controller = new AbortController()
    let left = false
    const limit = window.setTimeout(() => controller.abort(), READ_LIMIT)
    setState({ status: 'loading' })
    fetch(url, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`fetch failed: ${res.status}`)
        return res.text()
      })
      .then((text) => setState({ status: 'ready', text }))
      .catch(() => {
        if (left) return
        setState({ status: 'error' })
        onBroken?.(true)
      })
      .finally(() => window.clearTimeout(limit))
    return () => {
      left = true
      controller.abort()
    }
  }, [url, onBroken])

  if (state.status === 'loading') {
    return <Loading className="py-8" words="portal.material.notesLoading" />
  }
  if (state.status === 'error') {
    return (
      <>
        <p data-absent className="text-ink-muted py-8 text-center">
          {t('portal.material.notesFailed')}
        </p>
        <OpenLink url={url} primary />
      </>
    )
  }
  return (
    <div>
      {framed('text', <MarkdownContent markdown={state.text} size="page" />)}
      <OpenLink url={url} />
    </div>
  )
}

/** What the portal shows itself, in the frame that can take the whole screen. */
type Framed = (
  look: ComponentProps<typeof MaterialFrame>['look'],
  shown: ReactNode,
  className?: string,
) => ReactNode

export function PortalMaterialView({
  media,
  item,
  slide,
  onSlide,
  onBroken,
  lesson,
  full,
}: {
  media: PortalMediaResponse
  item: PortalMaterialItem
  slide?: number
  onSlide?: (slide: number) => void
  /** True — a slide, a recording or a text has not come from the storage; false — a slide has after all. */
  onBroken?: (broken: boolean) => void
  /** The name of the lesson, over a material on the whole screen. */
  lesson?: string
  /** None — the material does not open over the whole screen: a task's own. */
  full?: FullScreen
}) {
  const t = useT()
  const first = kindOf(item) === 'video'
  const wide = full?.open === true
  const framed: Framed = (look, shown, className) => (
    <MaterialFrame
      full={full}
      lesson={lesson}
      purpose={purposeOf(item)}
      look={look}
      tall={media.kind === 'external' && media.url?.includes('/shorts/')}
      className={className}
    >
      {shown}
    </MaterialFrame>
  )
  if (media.kind === 'slides') {
    const slides = media.slide_urls ?? []
    if (slides.length === 0) {
      return (
        <p className="text-ink-muted py-8 text-center">{t('portal.material.slidesPending')}</p>
      )
    }
    return framed(
      'screen',
      <SlidesCarousel
        slides={slides}
        first={slide}
        onSlide={onSlide}
        onBroken={onBroken}
        full={wide}
      />,
    )
  }

  if (media.kind === 'external') {
    if (!media.url) return <Unrenderable />
    // Only YouTube is embedded; an arbitrary web origin is linked out, not
    // iframed (corrective 4 / ratify Q1). The embed loads only after the
    // student's click (privacy, З1); key resets it for every new video.
    const embed =
      item.source_type === 'video' ? youtubeEmbedUrl(media.url) : null
    if (embed) {
      return (
        <div className={first ? 'max-lg:contents' : undefined}>
          {framed(
            'screen',
            <YoutubeClickToPlay
              key={embed}
              embedUrl={embed}
              title={item.label}
              materialId={item.id}
              full={wide}
            />,
            first ? VIDEO_FIRST : undefined,
          )}
          <OpenLink url={media.url} />
        </div>
      )
    }
    return (
      <div className="py-4">
        <OpenLink url={media.url} primary />
      </div>
    )
  }

  if (media.kind === 'file') {
    if (!media.url) return <Unrenderable />
    const url = media.url
    if (item.source_type === 'code' || item.source_type === 'data') {
      // R7 (task-code-materials): code is download-only — single file and
      // project archive alike; so is a data file, whatever its extension. The URL is presigned with an attachment
      // disposition server-side (R3), so no inline render is attempted.
      return (
        <div className="py-4">
          <a href={url} className="btn-primary inline-flex" download>
            {t('portal.material.download')}
            <Download size={16} />
          </a>
        </div>
      )
    }
    if (item.source_type === 'video') {
      return (
        <div className={first ? 'max-lg:contents' : undefined}>
          {framed(
            'screen',
            <MediaFile
              kind="video"
              src={url}
              materialId={item.id}
              onBroken={onBroken}
              className={clsx(
                'w-full bg-ink',
                wide
                  ? 'h-full'
                  : 'rounded-2xl max-lg:max-h-[inherit] max-lg:rounded-none max-lg:[aspect-ratio:auto_16/9]',
              )}
            />,
            first ? VIDEO_FIRST : undefined,
          )}
          <OpenLink url={url} />
        </div>
      )
    }
    if (item.source_type === 'audio') {
      return (
        <div>
          <MediaFile
            kind="audio"
            src={url}
            materialId={item.id}
            onBroken={onBroken}
            className="w-full"
          />
          <OpenLink url={url} />
        </div>
      )
    }
    // Text-family allowlist by the signed key's extension (ratify Р1/Р2, крок Б).
    // Total: every branch returns; the final else covers docx and any future
    // extension with an honest no-preview notice, never a broken iframe.
    const ext = extOf(url)
    const fileFrame = wide
      ? 'block h-full w-full bg-white'
      : 'w-full h-[60vh] rounded-lg border border-canvas-dark/40 bg-white'
    if (ext === 'pdf') {
      // F5 (task-code-materials): the served-file iframe is sandboxed (no
      // scripts, no same-origin) for every type EXCEPT pdf — the built-in pdf
      // viewer breaks under sandbox, and the spoofed-pdf-MIME risk is accepted
      // (author→student trust boundary).
      return (
        <div>
          {framed('file', <iframe src={url} title={item.label} className={fileFrame} />)}
          <OpenLink url={url} />
        </div>
      )
    }
    if (ext === 'md' || ext === 'markdown') {
      return <MarkdownMaterial url={url} framed={framed} onBroken={onBroken} />
    }
    if (ext === 'txt' || ext === 'html' || ext === 'htm') {
      // Best-effort inline; sandboxed (no scripts, no same-origin).
      return (
        <div>
          {framed('file', <iframe src={url} title={item.label} sandbox="" className={fileFrame} />)}
          <OpenLink url={url} />
        </div>
      )
    }
    // docx and any future/unknown extension → no inline preview, honest notice.
    return (
      <div className="py-8 text-center">
        <p className="text-ink-muted">{t('portal.material.noPreview')}</p>
        <OpenLink url={url} primary />
      </div>
    )
  }

  // Unknown kind — total default (corrective 1).
  return media.url ? (
    <div className="py-4">
      <OpenLink url={media.url} primary />
    </div>
  ) : (
    <Unrenderable />
  )
}
