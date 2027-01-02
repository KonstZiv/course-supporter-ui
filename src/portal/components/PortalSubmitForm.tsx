import { useEffect, useId, useRef, useState } from 'react'
import { Loader2, Upload, CheckCircle2, Info, AlertCircle } from 'lucide-react'
import { clsx } from 'clsx'
import {
  criteriaNotReady,
  portalApi,
  PortalApiError,
  priceChanged,
  refusedFiles,
  unitsShortfall,
} from '../api/portalClient'
import type {
  PortalLanguageEntry,
  PortalNotOpened,
  PortalTaskBase,
  SubmissionPolicyEntry,
} from '../types'
import { getPortalLanguages } from '../languages'
import { reveal } from '../reveal'
import { reviewLanguageOf } from '../reviewLanguage'
import { iso3Of } from '../../i18n/languages'
import { formatFileSize } from '../rejectionReasons'
import { getSubmissionPolicy, policyFor } from '../submissionPolicy'
import { submitErrorMessage } from '../submissionCodes'
import { formatCount, noteLength, STUDENT_NOTE_MAX_CHARS } from '../studentNote'
import { costView, type CostView } from '../reviewCost'
import { priceGrew } from '../unitsTexts'
import { UnreadableFiles, workOf } from '../work'
import { useDraft } from '../hooks/useDraft'
import { useRetry } from '../hooks/useOnRecovery'
import { useReviewEstimate } from '../hooks/useReviewEstimate'
import { useUnitsWait } from '../hooks/useUnitsWait'
import { useWork } from '../hooks/useWork'
import { CostCard, UnitsShortPanel } from './billing/UnitsCost'
import { RefusedFiles } from './RefusedFiles'
import { WorkFiles } from './WorkFiles'
import { useLanguage, useT } from '../../i18n/LanguageContext'

type SubmitState = 'idle' | 'submitting' | 'success' | 'duplicate' | 'error' | 'closed'

// Submission form for a task node (Phase 6 / T4b, c3a). The act of submitting +
// driving the overlay to pending; the read-path (own attempts, review detail,
// terminal-state UX / DD-6-D) is c3b. The three POST outcomes are visually
// distinct (corrective 1): success (new attempt) / duplicate (neutral) /
// error (4xx / network). On success the parent re-fetches the tree so the
// server-computed overlay flips none→pending (corrective: no optimistic drift);
// on duplicate NO re-fetch (no new attempt was created).
//
// It also READS on mount (step Г2 §2.1): the allowed language list. It fails
// soft — the field is not required to submit. The field opens on the language
// of the pages (Г-1 §5, ``defaultReviewLanguage``).
//
// And the price (BIL-E, stage 2b): before a submission the form asks what a
// review of this task costs — on opening, and for every file chosen — and
// says it (``reviewCost``). When the units are short, a panel stands in place
// of the button, the file stays chosen, and the form looks at the units until
// they are enough. While charging is off, nothing of it shows. The price on screen
// goes with the work, and the server takes no more: grown since, it is a refusal
// (409), the form says the new one, and the work stays chosen.
//
// Homework is one or several files, a project one archive (``WorkFiles``); the
// price is asked for exactly what would be sent (``useWork``). Before sending the
// files are read again: a file corrected after the price goes as it is by then,
// and the price is not asked again. The comment and the review language outlive a
// reload (``useDraft``). A test answered with a file has none of this: its form is
// the browser's own field, as it was.
//
// A task whose author has not had its criteria composed takes no works yet: the
// words say so in place of the form. Told of it with work begun, the form stays with
// the words beside it and may be sent again: the server judges, and takes nothing
// for a refusal. The comment is kept either way. There is no price meanwhile, on
// screen or with the work, and one word about sending: the latest.
export function PortalSubmitForm({
  taskId,
  taskType = null,
  courseLanguage = null,
  base = null,
  settledIds,
  attempted,
  closed = false,
  onClosed,
  onSubmitted,
  onNotSent,
}: {
  taskId: string
  // Which row of the submission policy applies (step Д). Crosses the wire as a
  // free string, so it is kept as one here and narrowed at the lookup.
  taskType?: string | null
  // Step Д: the course's own language (ISO 639-3) off the tree root, so the
  // "course language" option can send the code it names instead of sending
  // nothing and letting the server fall back to the student's preference.
  // Null only if the root carries none, which a CHECK forbids.
  courseLanguage?: string | null
  // KD18 P5: the active base descriptor for a project task (null for a
  // non-project task or a base-less project). Drives the auto-echo + D5 gating.
  base?: PortalTaskBase | null
  // Ids of the attempts no longer under review: the "sent" notice lives until
  // the attempt it announces is one of them — see the effect below. Undefined —
  // the list has not come yet.
  settledIds?: string[]
  // Whether the student has sent work for this task before: the form is then
  // "submit again". Not given for a test answered with a file, whose form keeps
  // the words it had.
  attempted?: boolean
  // The task takes no works yet, by the course on screen; ``onClosed`` — the server
  // has it otherwise, either way, and the course is to be read again.
  closed?: boolean
  onClosed?: () => void
  onSubmitted: (submissionId: string) => void
  // The work was on its way and is not a new attempt: the form says why, and it
  // may be out of sight by then (``TaskWork`` hides it behind a tab).
  onNotSent?: () => void
}) {
  const isTest = attempted === undefined
  const draft = useDraft(isTest ? null : taskId)
  const [begun] = useState(draft.begun)
  const [note, setNote] = useState(begun.note ?? '')
  const [state, setState] = useState<SubmitState>('idle')
  const [message, setMessage] = useState('')
  // The files a refusal named; shown under ``message``.
  const [refused, setRefused] = useState<PortalNotOpened[]>([])
  // Empty string is the "course language" option — the absence of a choice,
  // not a choice of nothing. It is never sent (the server reads a blank form
  // value as "not given" anyway, but sending it would still be noise).
  // The review language the student picked in the field, now or before a reload;
  // else the field opens on the default (``reviewLanguageOf``).
  const [chosenLanguage, setChosenLanguage] = useState<string | null>(begun.language ?? null)
  const [languages, setLanguages] = useState<PortalLanguageEntry[]>([])
  const [policy, setPolicy] = useState<SubmissionPolicyEntry | null>(null)
  // The attempt this form announced and is still announcing. Cleared when the
  // list below has news of it — the notice has nothing left to say then.
  const [sentId, setSentId] = useState<string | null>(null)
  // Remounts the file input so a cleared field really is empty, and so picking
  // the SAME file again still fires a change event.
  const [pickerKey, setPickerKey] = useState(0)
  // After a non-duplicate submission the server reserves units asynchronously,
  // so the immediate file-less estimate can still carry the pre-reserve balance.
  // Hide the cost card until the student picks a new file or the review has come.
  const [sentAwaitingFile, setSentAwaitingFile] = useState(false)

  // The reader's language — not the review's (``language`` above).
  const uiLanguage = useLanguage()
  const t = useT()
  // The task's own kind until the policy has come, or if it does not.
  const single = policy?.archive_only ?? taskType === 'project'
  const { files, setFiles, problemOf, together, unfit, setUnreadable, work } = useWork(
    policy,
    single,
    !isTest,
  )
  const language = reviewLanguageOf(chosenLanguage, iso3Of(uiLanguage), courseLanguage, languages)
  // Every option now sends the code it names. "Мовою курсу" used to send
  // nothing, which made the server fall back — to the student's STORED
  // preference first, so a student whose last review was in English got
  // English again under a label promising the course's language. Measured
  // 2026-09-04 on a ukr course. The absence of a choice is no longer the way
  // to ask for the course language; naming it is.
  const responseLanguage = language || courseLanguage || null
  const estimate = useReviewEstimate(taskId, closed ? undefined : work, responseLanguage)
  const { refresh: askPrice, retry: askPriceOwed, shown } = estimate
  // The price the server refused as out of date, and the work it was the price of.
  const [outdated, setOutdated] = useState<{
    price: number
    work: typeof work
    language: string | null
  } | null>(null)
  const say = (next: SubmitState, words = '', about: PortalNotOpened[] = []) => {
    setState(next)
    setMessage(words)
    setRefused(about)
    setOutdated(null)
  }

  // By the course on screen, or by the answer about the price.
  const noWorks = closed || estimate.outcome.status === 'closed'
  const [doors, setDoors] = useState({ closed, noWorks, inPlace: closed })
  if (closed !== doors.closed || noWorks !== doors.noWorks) {
    // Decided as the doors close, and not again while the student writes.
    const nothingBegun = state === 'idle' && files.length === 0 && note === ''
    setDoors({ closed, noWorks, inPlace: closed && nothingBegun })
    // Why a work was refused before they closed is out of date. Why one sent since was
    // is not: the server may take works by now, and the page not know it.
    if (state === (noWorks ? 'error' : 'closed')) say('idle')
  }
  // Files that cannot be sent have no price, nor has a task that takes none.
  const cost: CostView = unfit || closed
    ? { kind: 'nothing' }
    : costView(uiLanguage, estimate.outcome, estimate.last)
  useUnitsWait(cost.kind === 'panel' ? cost.threshold : null, estimate.askAgain)
  // The answer is on its way and charging is known to be on: no sending yet.
  const costGated = cost.kind === 'line' && cost.gated

  const refusedAsClosed = state === 'closed' || estimate.outcome.status === 'closed'
  const tellClosed = useRef(onClosed)
  useEffect(() => {
    tellClosed.current = onClosed
  }, [onClosed])
  useEffect(() => {
    if (refusedAsClosed && !closed) tellClosed.current?.()
  }, [refusedAsClosed, closed])

  // The list is a server-side constant, so one fetch per SPA session (the
  // singleton) covers every task the student opens.
  const tries = useRetry(languages.length === 0 || policy === null)
  useEffect(() => {
    let active = true
    getPortalLanguages()
      .then((items) => {
        if (active) setLanguages(items)
      })
      // A failure leaves the field at "course language" — the same behaviour
      // as before this field existed, and a submission still works.
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [tries])

  // What the door accepts, for THIS assignment kind (step Д, DD-SP-V). Fails
  // soft exactly like the language list above: a policy that does not arrive
  // leaves the form sending the file and the server answering — the same
  // outcome as before this endpoint existed, and the same one the form
  // already gives when the language list fails.
  useEffect(() => {
    let active = true
    getSubmissionPolicy()
      .then((p) => {
        if (active) setPolicy(policyFor(p, taskType))
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [taskType, tries])

  // D5 gating: a project task whose base EXISTS but is not READY blocks submit
  // (the base is not usable yet). base === null (no base attached) is a DISTINCT
  // state — submit is ALLOWED (an all-new delta), no echo is sent. BE-409
  // BASE_NOT_READY stays the authoritative backstop for a render↔submit race.
  const baseNotReady = base != null && base.state !== 'ready'

  // The comment's cap (hotfix 6), counted as the server counts it. Held softly:
  // a longer comment stays in the field whole — a pasted question is never cut
  // short without the student seeing it — and the form will not send it.
  const noteChars = noteLength(note)
  const noteTooLong = noteChars > STUDENT_NOTE_MAX_CHARS
  const noteCounterId = useId()

  const handleFiles = (next: File[]) => {
    setFiles(next)
    if (next.length > 0) setSentAwaitingFile(false)
    say('idle')
    setSentId(null)
  }

  // The notice that the work is sent and its review awaited is true while the attempt
  // is under review, and on a phone it is all the student sees of it: the list
  // is below the screen. Once the list has news of the attempt, a word frozen at
  // the instant of sending would stand beside a finished review.
  useEffect(() => {
    if (sentId !== null && settledIds?.includes(sentId)) {
      setSentId(null)
      setState('idle')
      setMessage('')
      if (!isTest) setSentAwaitingFile(false)
    }
  }, [sentId, settledIds, isTest])

  // While a work is under review the most it may cost is set aside; its result
  // gives back what was not spent, and the units said here are out of date. Any other
  // list is the time to ask for a price that could not be had. (A test answered with a
  // file asks for its price again with the next file.)
  const settledBefore = useRef(settledIds)
  useEffect(() => {
    const before = settledBefore.current
    settledBefore.current = settledIds
    if (isTest || !settledIds) return
    if (before && settledIds.some((id) => !before.includes(id))) askPrice()
    else askPriceOwed()
  }, [settledIds, isTest, askPrice, askPriceOwed])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    // corrective 4: lock — no double POST
    if (files.length === 0 || unfit || state === 'submitting') return
    if (noteTooLong) return // the button is off too; this holds an Enter submit
    if (costGated || cost.kind === 'panel') return // no button; this holds an Enter submit
    // Client size preflight (corrective 2); the server re-checks (422). The
    // cap and the number in the sentence both come from the policy for this
    // assignment kind — a project is allowed ten times what a single file is,
    // and the old literal refused it before the request was ever made. No
    // policy (not loaded, unknown kind) → no preflight, and the server
    // answers. (Here for a test; other work is ``unfit`` by now.)
    if (policy !== null && files[0]!.size > policy.max_bytes) {
      const max = formatFileSize(uiLanguage, policy.max_bytes)
      say('error', t('portal.submit.fileTooLarge', { max }))
      return
    }
    say('submitting')
    const settleDraft = draft.send()
    const fd = new FormData()
    if (responseLanguage) fd.append('response_language', responseLanguage)
    if (note.trim()) fd.append('student_note', note.trim())
    if (shown !== null) fd.append('shown_price_units', String(shown))
    // Auto-echo the base snapshot_hash from the descriptor (KD18 P5) — sent ONLY
    // when a READY base is attached (snapshot_hash is null otherwise). The
    // student never sees or types it; base === null → no echo (all-new delta).
    if (base?.snapshot_hash) fd.append('base_snapshot_hash', base.snapshot_hash)
    try {
      fd.append('file', isTest ? files[0]! : await workOf(files))
      const res = await portalApi.submitTask(taskId, fd)
      if (res.duplicate) {
        // corrective 1: neutral, NOT an error; no new attempt → no re-fetch.
        settleDraft(false)
        say('duplicate', t('portal.submit.duplicate'))
        onNotSent?.()
      } else {
        say('success', t('portal.submit.sent'))
        setSentAwaitingFile(true)
        // The work is sent; the form is not a record of it. Leaving the file,
        // the note and an enabled button behind invites a second identical
        // submission that only the server's hash check refuses.
        setFiles([])
        setNote((now) => (now === note ? '' : now)) // not what is written since
        settleDraft(true)
        setPickerKey((k) => k + 1)
        setSentId(res.submission_id)
        onSubmitted(res.submission_id) // re-fetch the tree → overlay none→pending
      }
    } catch (err) {
      settleDraft(false)
      if (err instanceof UnreadableFiles) {
        // Said under each of them.
        setUnreadable(err.files)
        say('idle')
        onNotSent?.()
        return
      }
      if (err instanceof PortalApiError && err.status === 401) return // centralised
      // Another reason than the doors: the course on screen may be wrong about them.
      if (closed && !criteriaNotReady(err)) tellClosed.current?.()
      // The server's safeguard: the units are short after all. The same panel,
      // with the server's numbers; the file stays, and nothing is sent again
      // until the student presses the button.
      const shortfall = unitsShortfall(err)
      if (shortfall !== null) {
        say('idle')
        estimate.refused(shortfall)
        onNotSent?.()
        return
      }
      if (criteriaNotReady(err)) say('closed')
      else say('error', submitErrorMessage(uiLanguage, err), refusedFiles(err))
      const changed = priceChanged(err)
      if (changed !== null) {
        if (shown !== null) setOutdated({ price: shown, work, language: responseLanguage })
        estimate.repriced(changed)
      }
      onNotSent?.()
    }
  }

  // Which language "course language" actually offers. Read from the list the
  // field already loaded — the same `name_native || name_en` the named options
  // below use, so the two never disagree about what a code is called. The
  // server serves a native name for every language on its list, read from
  // CLDR, so this reads "українська" for a Ukrainian course. `name_en` is the
  // fallback the contract's nullable type leaves room for.
  //
  // Falls back to the bare wording while the list is still loading, or if the
  // course's code is not on it: an option that names the wrong language would
  // be worse than one that names none.
  const courseLanguageName = languages.find((l) => l.code === courseLanguage)
  const courseLanguageLabel =
    courseLanguageName === undefined
      ? t('portal.submit.courseLanguage')
      : t('portal.submit.courseLanguageNamed', {
          name: courseLanguageName.name_native || courseLanguageName.name_en,
        })

  // The new price is said once it is on screen; while it is asked for, nothing is.
  // The price of another language, chosen while the work was on its way, is no change.
  let words = message
  if (outdated?.work === work && outdated?.language === responseLanguage) {
    if (estimate.outcome.status === 'pending') words = ''
    else if (shown !== null && shown > outdated.price) {
      words = priceGrew(uiLanguage, outdated.price, shown)
    }
  }

  const tone =
    state === 'success'
      ? 'bg-forest-pale text-forest'
      : state === 'duplicate'
        ? 'bg-navy/10 text-navy'
        : 'bg-coral-pale text-coral'
  const Icon =
    state === 'success' ? CheckCircle2 : state === 'duplicate' ? Info : AlertCircle

  // Any other word is newer, and stands alone: that the server has the work, or why not.
  const takesNone = state === 'closed' || (noWorks && state === 'idle')
  const notYet = 'rounded-xl bg-navy-pale p-4 text-ink'
  if (doors.inPlace) return <p className={notYet}>{t('portal.work.notYet')}</p>
  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <h3 className="font-display text-lg text-ink">
        {t(
          isTest
            ? 'portal.submit.title'
            : attempted
              ? 'portal.work.submitAgain'
              : 'portal.work.submit',
        )}
      </h3>
      {isTest ? (
        <input
          key={pickerKey}
          type="file"
          accept={policy?.accept.join(',')}
          onChange={(e) => handleFiles([...(e.target.files ?? [])].slice(0, 1))}
          aria-label={t('portal.submit.fileLabel')}
          className="block w-full text-sm text-ink-light file:mr-3 file:rounded-lg
                     file:border-0 file:bg-canvas-dark file:px-3 file:py-1.5
                     file:text-ink file:cursor-pointer max-lg:file:py-3"
        />
      ) : (
        <WorkFiles
          files={files}
          onChange={handleFiles}
          single={single}
          accept={policy?.accept.join(',')}
          locked={state === 'submitting'}
          problemOf={problemOf}
          together={together}
        />
      )}
      <label className="block">
        <span className="block text-sm font-medium text-ink mb-1.5">
          {t('portal.submit.reviewLanguage')}
        </span>
        <select
          value={language}
          onChange={(e) => {
            setChosenLanguage(e.target.value)
            draft.keep({ language: e.target.value })
            if (outdated !== null) say('idle')
          }}
          className={clsx('input', !isTest && 'xl:px-2.5')}
        >
          {/* Hidden when the root carries no language — a CHECK forbids it,
              so this is a malformed root rather than a state to design for,
              and an option that cannot say which language it means is worse
              than no option: the named languages below still work. */}
          {courseLanguage !== null && (
            <option value="">{courseLanguageLabel}</option>
          )}
          {languages.map((l) => (
            <option key={l.code} value={l.code}>
              {/* Each language named as it names itself, from the CLDR-backed
                  ``name_native`` the server sends for every entry on its list.
                  ``name_en`` is what the nullable contract falls back to. */}
              {l.name_native || l.name_en}
            </option>
          ))}
        </select>
      </label>
      <div>
        <textarea
          value={note}
          onChange={(e) => {
            setNote(e.target.value)
            draft.keep({ note: e.target.value })
          }}
          placeholder={t('portal.submit.notePlaceholder')}
          aria-label={t('portal.submit.noteLabel')}
          aria-describedby={noteCounterId}
          aria-invalid={noteTooLong || undefined}
          rows={2}
          className="input"
        />
        <div
          id={noteCounterId}
          className={`mt-1 flex items-start justify-between gap-3 text-xs ${
            noteTooLong ? 'text-coral' : 'text-ink-muted'
          }`}
        >
          <span aria-live="polite">
            {noteTooLong &&
              t('portal.submit.noteTooLong', { max: formatCount(STUDENT_NOTE_MAX_CHARS) })}
          </span>
          <span className="shrink-0 tabular-nums">
            {formatCount(noteChars)} / {formatCount(STUDENT_NOTE_MAX_CHARS)}
          </span>
        </div>
      </div>
      <div aria-live="polite" className="empty:hidden">
        {cost.kind === 'line' && <p className="text-sm text-ink-light">{cost.text}</p>}
        {cost.kind === 'refusal' && cost.text !== words && (
          <div className="flex items-start gap-2 p-3 rounded-xl text-sm bg-coral-pale text-coral">
            <AlertCircle size={16} className="shrink-0 mt-0.5" />
            <div className="min-w-0">
              {cost.text}
              <RefusedFiles files={cost.files} said={cost.text} />
            </div>
          </div>
        )}
        {cost.kind === 'card' && !sentAwaitingFile && (
          <CostCard text={cost.text} nowEnough={cost.nowEnough} />
        )}
      </div>
      <div aria-live="polite" className="empty:hidden">
        {takesNone && (
          // Brought into view as the answer to a press alone.
          <p ref={state === 'closed' ? reveal : undefined} className={notYet}>
            {t('portal.work.notYet')}
          </p>
        )}
        {words && (
          <div
            ref={isTest ? undefined : reveal}
            className={`flex items-start gap-2 p-3 rounded-xl text-sm ${tone}`}
          >
            <Icon size={16} className="shrink-0 mt-0.5" />
            <div className="min-w-0">
              {words}
              <RefusedFiles files={refused} said={words} />
            </div>
          </div>
        )}
      </div>
      {cost.kind === 'panel' ? (
        <div data-short>
          <UnitsShortPanel text={cost.text} fileChosen={files.length > 0} />
        </div>
      ) : (
        <button
          type="submit"
          disabled={
            files.length === 0 ||
            unfit ||
            state === 'submitting' ||
            state === 'duplicate' ||
            baseNotReady ||
            noteTooLong ||
            costGated
          }
          title={baseNotReady ? t('portal.submit.baseNotReadyTitle') : undefined}
          className={clsx('btn-primary', !isTest && 'xl:w-full xl:px-3')}
        >
          {state === 'submitting' ? (
            <Loader2 size={18} className="animate-spin" />
          ) : (
            <>
              <Upload size={16} />
              {t(isTest ? 'portal.submit.send' : 'portal.work.send')}
            </>
          )}
        </button>
      )}
      {baseNotReady && (
        <p className="text-xs text-ink-muted">
          {t('portal.submit.baseNotReadyNote')}
        </p>
      )}
    </form>
  )
}
