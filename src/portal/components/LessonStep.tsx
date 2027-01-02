import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Maximize } from 'lucide-react'
import { clsx } from 'clsx'
import { portalApi } from '../api/portalClient'
import type {
  PortalMaterialItem,
  PortalMediaResponse,
  PortalSubmissionListItem,
} from '../types'
import type { FullScreen } from '../hooks/useFullScreen'
import { useRetry } from '../hooks/useOnRecovery'
import type { TaskView } from '../stores/place'
import { materialError } from '../materialError'
import { isUnderReview } from '../presentationPhrases'
import { newsOf } from '../progress'
import { kindOf, purposeAndLength, takesWork } from '../purpose'
import { Loading } from './Loading'
import { PortalMaterialView, VIDEO_FIRST } from './PortalMaterialView'
import { PortalSubmitForm } from './PortalSubmitForm'
import { PortalSubmissionsList } from './PortalSubmissionsList'
import { PortalTestForm } from './PortalTestForm'
import { TaskFiles } from './TaskFiles'
import { TaskWork } from './TaskWork'
import { useT } from '../../i18n/LanguageContext'
import type { MessageKey } from '../../i18n/translate'

// One step of a lesson, open: what it is, its name and description, its
// content and, for a task, the way to answer it and the attempts. The page
// mounts it anew for every step (a key), so nothing of one step — a form, an
// answer, a video that plays — reaches the next.
//
// The content is asked for when the student opens the step, once, and for no
// other step: the server records this request as "opened". The presigned
// URL is fresh on each open (300-min TTL); seamless mid-session refresh is
// DD-6-B. Async states are explicit: loading, and an error said here — never an
// empty step. 401 is NOT caught: it is centralised in portalClient.
//
// A test answered with its answers (``test_form === true``, DD-SP-BD) has no
// content to ask for: the server answers 404 for it, and the form is the test.
// A backend that does not send the flag leaves the file form.
//
// Homework and a project have the place to submit and the result beside their
// text (``TaskWork``); a test has its form and its attempts under it, here.
//
// On a phone (narrower than ``lg``) a video comes first and its name, number and
// description under it. In the markup they stay before it, for a screen reader:
// the article is a flex column there, and the video is ordered to its top.
//
// A material the portal shows itself opens over the whole screen (``full``); a
// file only to download, a link, a test and a task have no such button.
export function LessonStep({
  item,
  number,
  total,
  lesson,
  full,
  explainsSteps = false,
  stepsOverlay,
  courseLanguage = null,
  returned = false,
  slide,
  onSlide,
  view,
  onView,
  onOpened,
  onNews,
  onClosed,
  onSubmitted,
}: {
  item: PortalMaterialItem
  number: number
  total: number
  // The name of the lesson, over a material on the whole screen.
  lesson?: string
  full?: FullScreen
  // The hint for a newcomer: how to go through a lesson.
  explainsSteps?: boolean
  // On a phone: the way to all the steps, under what the step says of itself.
  stepsOverlay?: ReactNode
  // Step Д: the course language, read off the tree ROOT by the page. Passed
  // rather than fetched — the form needs it to say what "course language"
  // means, and the tree that carries it is already on screen.
  courseLanguage?: string | null
  // Come back to and not opened anew: the reader goes on from their place
  // (``usePlace``), which is not the name of the step; and from their slide.
  returned?: boolean
  slide?: number
  onSlide?: (slide: number) => void
  // The part of a task they had open, where its work is a file.
  view?: TaskView
  onView?: (view: TaskView) => void
  // The server has given a material it did not have as opened: by now it has.
  onOpened?: () => void
  // The attempts have an outcome the course on screen does not (``newsOf``).
  onNews?: (news: string[]) => void
  // Whether the task takes works may not be as the course on screen has it.
  onClosed?: () => void
  onSubmitted: () => void
}) {
  const hasContent = item.test_form !== true
  const isVideo = kindOf(item) === 'video'
  const [media, setMedia] = useState<PortalMediaResponse | null>(null)
  const [error, setError] = useState<MessageKey | null>(null)
  const t = useT()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const titleId = useId()
  // c3b: a successful submit (the form calls onSubmitted only on success, never
  // on a duplicate — corrective 1) bumps this so the attempts list re-fetches
  // the new row alongside the tree overlay (Q7).
  const [attemptsReload, setAttemptsReload] = useState(0)
  // Step Д: which attempts are no longer under review. Held here because the
  // form (above) and the list (below) are siblings — the notice one of them
  // prints retires when the other has the outcome of the attempt.
  const [settledIds, setSettledIds] = useState<string[]>()
  // Read when the list comes: were it to change ``handleListed``, the list would be
  // asked for again.
  const now = useRef({ item, onNews })
  useEffect(() => {
    now.current = { item, onNews }
  }, [item, onNews])
  const tellNews = useCallback((attempts: PortalSubmissionListItem[]) => {
    const news = newsOf(attempts, now.current.item.overlay)
    if (news.length > 0) now.current.onNews?.(news)
  }, [])
  const handleListed = useCallback(
    (attempts: PortalSubmissionListItem[] | null) => {
      if (attempts === null) return
      const settled = attempts.filter((a) => !isUnderReview(a.presentation.state))
      setSettledIds(settled.map((a) => a.id))
      tellNews(attempts)
    },
    [tellNews],
  )

  const handleSubmitted = () => {
    setAttemptsReload((n) => n + 1)
    onSubmitted()
  }

  // A step opened is read from its beginning.
  const opened = useRef(!returned)
  useEffect(() => {
    if (opened.current) titleRef.current?.focus({ preventScroll: true })
  }, [])

  // What the answer names — a slide, a recording, a text — comes after it from the
  // storage, and may not. The material is then read anew like one not read: its links,
  // which do not live long, are new too. And it opens at the slide it was left at.
  const [broken, setBroken] = useState(false)
  const [slideNow, setSlideNow] = useState(slide)
  const tries = useRetry(error !== null || broken)
  useEffect(() => {
    if (!hasContent) return
    let active = true
    setMedia(null)
    setError(null)
    setBroken(false)
    portalApi
      .material(item.id)
      .then((m) => {
        if (active) setMedia(m)
      })
      .catch((err) => {
        if (active) setError(materialError(err))
      })
    return () => {
      active = false
    }
  }, [item.id, hasContent, tries])

  const opensFirst = media !== null && item.kind === 'material' && item.opened === false
  useEffect(() => {
    if (opensFirst) onOpened?.()
  }, [opensFirst, onOpened])

  const widens = item.kind === 'material' ? full : undefined
  const canWiden = widens != null && widens.frame !== null
  const about = (
    <>
      <div
        className={
          canWiden ? 'grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 lg:gap-x-8' : undefined
        }
      >
        <p className="text-[0.9375rem] text-ink-muted">
          {t('portal.lesson.position', {
            n: number,
            total,
            purpose: purposeAndLength(t, item),
          })}
        </p>
        <h2
          ref={titleRef}
          id={titleId}
          tabIndex={-1}
          className="mt-1 break-words font-display text-[1.75rem] leading-tight text-ink focus:outline-none max-lg:col-span-2"
        >
          {item.label}
        </h2>
        {item.description?.trim() && (
          <p
            data-testid="material-description"
            className="mt-2 whitespace-pre-line break-words text-ink-light max-lg:col-span-2"
          >
            {item.description}
          </p>
        )}
        {canWiden && (
          <button
            ref={widens.opener}
            type="button"
            onClick={widens.expand}
            className="btn col-start-2 row-start-1 self-start border border-canvas-dark bg-white text-ink hover:bg-canvas-dark/50
                       max-lg:gap-1.5 max-lg:px-3 max-lg:text-sm lg:row-end-4"
          >
            <Maximize size={20} aria-hidden />
            {t('portal.fullScreen.open')}
          </button>
        )}
      </div>
      {explainsSteps && (
        <p className="mt-4 rounded-xl bg-navy-pale p-4 text-ink">{t('portal.lesson.hint')}</p>
      )}
      {takesWork(item) && (
        <p className="mt-4 rounded-xl bg-navy-pale p-4 text-ink lg:hidden">
          {t('portal.lesson.onComputer')}
        </p>
      )}
      {stepsOverlay}
    </>
  )
  const content = hasContent && (
    <div className={clsx('mt-5', isVideo && 'max-lg:contents')}>
      {media === null && !error && (
        <Loading
          className={clsx(
            'flex flex-col items-center justify-center px-5 py-12 text-center',
            // The video's own place, so that it does not push the name down.
            isVideo && `${VIDEO_FIRST} max-lg:aspect-video`,
          )}
        />
      )}
      {error && (
        <div
          data-absent
          className="p-3 rounded-xl bg-coral-pale text-coral text-sm max-lg:mt-5"
        >
          {t(error)}
        </div>
      )}
      {media && (
        <PortalMaterialView
          media={media}
          item={item}
          slide={slideNow}
          onSlide={(turnedTo) => {
            setSlideNow(turnedTo)
            onSlide?.(turnedTo)
          }}
          onBroken={setBroken}
          lesson={lesson}
          full={widens}
        />
      )}
    </div>
  )

  if (takesWork(item)) {
    return (
      <TaskWork
        item={item}
        titleId={titleId}
        about={about}
        text={
          <>
            {!!item.files?.length && <TaskFiles files={item.files} />}
            {content}
          </>
        }
        courseLanguage={courseLanguage}
        view={view}
        onView={onView}
        onClosed={onClosed}
        onListed={tellNews}
        onSubmitted={onSubmitted}
      />
    )
  }
  return (
    <article
      className={clsx(
        'max-lg:flex max-lg:flex-col',
        item.kind === 'task' && 'lg:rounded-2xl lg:border lg:border-canvas-dark lg:bg-white lg:p-7',
      )}
    >
      {about}
      {content}

      {item.kind === 'task' && (
        <div
          className={clsx('mt-6 space-y-8', hasContent && 'border-t border-canvas-dark pt-5')}
        >
          {item.test_form === true ? (
            <PortalTestForm
              taskId={item.id}
              courseLanguage={courseLanguage}
              settledIds={settledIds}
              onSubmitted={handleSubmitted}
            />
          ) : (
            <PortalSubmitForm
              taskId={item.id}
              taskType={item.task_type}
              courseLanguage={courseLanguage}
              settledIds={settledIds}
              onSubmitted={handleSubmitted}
            />
          )}
          <PortalSubmissionsList
            taskId={item.id}
            task={item}
            reloadKey={attemptsReload}
            onLoaded={handleListed}
          />
        </div>
      )}
    </article>
  )
}
