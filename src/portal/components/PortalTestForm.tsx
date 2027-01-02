import { useEffect, useState } from 'react'
import { Loader2, Send, CheckCircle2, AlertCircle, HelpCircle } from 'lucide-react'
import { doorRefusal, portalApi, PortalApiError, unitsShortfall } from '../api/portalClient'
import type { PortalLanguageEntry, TestStructureResponse } from '../types'
import { getPortalLanguages } from '../languages'
import { reveal } from '../reveal'
import { reviewLanguageOf } from '../reviewLanguage'
import { iso3Of } from '../../i18n/languages'
import { submitErrorMessage } from '../submissionCodes'
import { TEST_THRESHOLD, testCostView } from '../reviewCost'
import { useDraft } from '../hooks/useDraft'
import { useRetry } from '../hooks/useOnRecovery'
import { useReviewEstimate } from '../hooks/useReviewEstimate'
import { useUnitsWait } from '../hooks/useUnitsWait'
import { useLanguage, useT, type Translate } from '../../i18n/LanguageContext'
import { CostCard, UnitsShortPanel } from './billing/UnitsCost'
import { Loading } from './Loading'

type TestFormState = 'idle' | 'confirming' | 'submitting' | 'success' | 'error'

// The sentence that stands before sending when some questions have no tick
// (mentor-rebuild task 07, decision 23): the server takes such answers and
// counts those questions wrong, so the student is told which ones — before,
// not after.
function unansweredWarning(t: Translate, numbers: string[]): string {
  return t('portal.test.unanswered', { count: numbers.length, list: numbers.join(', ') })
}

/** The ticks kept from before, as far as this test has such answers. */
function ticksOn(test: TestStructureResponse, kept: Record<string, string[]>) {
  return Object.fromEntries(
    test.questions.map(({ number, options }) => [
      number,
      (kept[number] ?? []).filter((label) => options.some((o) => o.label === label)),
    ]),
  )
}

// A test answered with its answers (mentor-rebuild task 07). Stands in
// place of the content and of the file form, and only when the tree says so
// (``test_form === true``, DD-SP-BD).
//
// The questions and options are the server's own, as the test prints them —
// nothing of the key reaches this side, not even how many options are right,
// so every option carries a checkbox (decision 22). All the answers go in one
// submission with the version of the test they were given to. A question left
// without a tick is not refused — it is counted wrong — so the form asks first
// (decision 23). A refusal names its reason; the words are this side's
// (``submissionCodes.ts``), never the server's ``details``. When the test
// changed while the student answered, the form reads it again.
//
// The ticks and the review language outlive a reload (``useDraft``); the ticks
// only on the version of the test they were given to.
//
// After a submission the attempts list below takes over, exactly as for a
// file: ``onSubmitted`` reloads it and the tree, and the notice here stays while
// the attempt is under review, or until a new tick.
//
// Units (BIL-E, stage 2b): a test is reviewed without them while something of
// a package is left. The form asks the same estimate as the file form, without
// a file, and says only two things: who pays when the author does, and — when
// nothing is left — a panel in place of the button that waits for a purchase.
export function PortalTestForm({
  taskId,
  courseLanguage = null,
  settledIds = [],
  onSubmitted,
}: {
  taskId: string
  // The course's own language (ISO 639-3) off the tree root: the "course
  // language" option sends the code it names, as the file form does.
  courseLanguage?: string | null
  // Ids of the attempts no longer under review: the "sent" notice lives until
  // the attempt it announces is one of them.
  settledIds?: string[]
  onSubmitted: (submissionId: string) => void
}) {
  const draft = useDraft(taskId)
  const [structure, setStructure] = useState<TestStructureResponse | null>(null)
  const [loadError, setLoadError] = useState(false)
  // Bumped to read the test again — after the server said it changed.
  const [reloadKey, setReloadKey] = useState(0)
  // Question number → the labels ticked, in the order they were ticked.
  const [ticked, setTicked] = useState<Record<string, string[]>>({})
  const [state, setState] = useState<TestFormState>('idle')
  const [message, setMessage] = useState('')
  const [sentId, setSentId] = useState<string | null>(null)
  // The review language the student picked in the field; until then the
  // field opens on the default (``defaultReviewLanguage``).
  const [chosenLanguage, setChosenLanguage] = useState(() => draft.begun().language ?? null)
  const [languages, setLanguages] = useState<PortalLanguageEntry[]>([])

  // The reader's language — not the review's (``language`` above).
  const uiLanguage = useLanguage()
  const t = useT()
  const language = reviewLanguageOf(chosenLanguage, iso3Of(uiLanguage), courseLanguage, languages)
  const responseLanguage = language || courseLanguage || null
  const estimate = useReviewEstimate(taskId, null, responseLanguage)
  const cost = testCostView(estimate.outcome, estimate.last)
  useUnitsWait(cost === 'panel' ? TEST_THRESHOLD : null, estimate.askAgain)

  const tries = useRetry(loadError)
  useEffect(() => {
    let active = true
    setLoadError(false)
    portalApi
      .testStructure(taskId)
      .then((s) => {
        if (!active) return
        setStructure(s)
        // A new version may ask other questions: nothing ticked carries over. No
        // ticks at all may mean answers on their way, which are not to be forgotten
        // before the server has taken them.
        const { test } = draft.begun()
        const same = test?.version === s.version
        setTicked(same ? ticksOn(s, test.ticked) : {})
        if (test && !same) draft.keep({ test: undefined })
      })
      .catch((err) => {
        if (!active) return
        if (err instanceof PortalApiError && err.status === 401) return // centralised
        setLoadError(true)
      })
    return () => {
      active = false
    }
  }, [taskId, reloadKey, draft, tries])

  // The language list — the same read, failing soft the same way, as the file
  // form's review-language field; the same default (``defaultReviewLanguage``).
  const languageTries = useRetry(languages.length === 0)
  useEffect(() => {
    let active = true
    getPortalLanguages()
      .then((items) => {
        if (active) setLanguages(items)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [languageTries])

  useEffect(() => {
    if (sentId !== null && settledIds.includes(sentId)) {
      setSentId(null)
      setState('idle')
      setMessage('')
    }
  }, [sentId, settledIds])

  const toggle = (number: string, label: string) => {
    const current = ticked[number] ?? []
    const next = {
      ...ticked,
      [number]: current.includes(label)
        ? current.filter((l) => l !== label)
        : [...current, label],
    }
    setTicked(next)
    if (structure) draft.keep({ test: { version: structure.version, ticked: next } })
    // A new tick is a new attempt in the making: the last outcome has had its say.
    if (state !== 'idle' && state !== 'submitting') {
      setState('idle')
      setMessage('')
      setSentId(null)
    }
  }

  const unanswered =
    structure === null
      ? []
      : structure.questions
          .filter((q) => (ticked[q.number] ?? []).length === 0)
          .map((q) => q.number)

  const send = async () => {
    if (structure === null) return
    setState('submitting')
    setMessage('')
    const settleDraft = draft.send()
    // Every question goes, a blank one as an empty list: "answered nothing" is
    // what the student confirmed, and the server counts it wrong.
    const answers = Object.fromEntries(
      structure.questions.map((q) => [q.number, ticked[q.number] ?? []]),
    )
    try {
      const res = await portalApi.submitTest(taskId, {
        answers,
        test_version: structure.version,
        ...(responseLanguage ? { response_language: responseLanguage } : {}),
      })
      setState('success')
      setMessage(t('portal.submit.sent'))
      setTicked({})
      settleDraft(true)
      setSentId(res.submission_id)
      onSubmitted(res.submission_id)
    } catch (err) {
      settleDraft(false)
      if (err instanceof PortalApiError && err.status === 401) return // centralised
      // Nothing of a package is left after all: the panel, the ticks stay.
      const shortfall = unitsShortfall(err)
      if (shortfall !== null) {
        setState('idle')
        setMessage('')
        estimate.refused(shortfall)
        return
      }
      setState('error')
      setMessage(submitErrorMessage(uiLanguage, err))
      if (doorRefusal(err)?.code === 'TEST_VERSION_CHANGED') {
        setReloadKey((k) => k + 1)
      }
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (structure === null || state === 'submitting') return // no double POST
    if (cost === 'panel') return // no button; this holds an Enter submit
    if (unanswered.length > 0 && state !== 'confirming') {
      setState('confirming')
      return
    }
    void send()
  }

  const courseLanguageName = languages.find((l) => l.code === courseLanguage)
  const courseLanguageLabel =
    courseLanguageName === undefined
      ? t('portal.submit.courseLanguage')
      : t('portal.submit.courseLanguageNamed', {
          name: courseLanguageName.name_native || courseLanguageName.name_en,
        })

  const accepting = structure?.accepting_answers === true
  const tone = state === 'success' ? 'bg-forest-pale text-forest' : 'bg-coral-pale text-coral'
  const Icon = state === 'success' ? CheckCircle2 : AlertCircle

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <h3 className="font-display text-lg text-ink">{t('portal.test.title')}</h3>

      {structure === null && !loadError && (
        <Loading words="portal.test.loading" />
      )}
      {loadError && (
        <div data-absent className="p-3 rounded-xl bg-coral-pale text-coral text-sm">
          {t('portal.test.loadFailed')}
        </div>
      )}

      {structure !== null && (
        <>
          <ol className="space-y-4 list-none p-0">
            {structure.questions.map((q) => (
              <li key={q.number}>
                <fieldset>
                  <legend className="text-sm font-medium text-ink">
                    {q.number}. {q.text}
                  </legend>
                  <div className="mt-2 space-y-1.5 max-lg:space-y-0">
                    {q.options.map((o) => (
                      <label
                        key={o.label}
                        className="flex items-start gap-2 text-sm text-ink-light max-lg:min-h-11
                                   max-lg:items-center max-lg:py-2"
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5 shrink-0 max-lg:mt-0"
                          checked={(ticked[q.number] ?? []).includes(o.label)}
                          onChange={() => toggle(q.number, o.label)}
                          disabled={!accepting || state === 'submitting'}
                        />
                        <span>
                          {o.label}) {o.text}
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </li>
            ))}
          </ol>

          {!accepting ? (
            <p className="p-3 rounded-xl bg-canvas-dark text-ink-muted text-sm">
              {t('portal.test.notAccepting')}
            </p>
          ) : (
            <>
              <label className="block">
                <span className="block text-sm font-medium text-ink mb-1.5">
                  {t('portal.submit.reviewLanguage')}
                </span>
                <select
                  value={language}
                  onChange={(e) => {
                    setChosenLanguage(e.target.value)
                    draft.keep({ language: e.target.value })
                  }}
                  className="input"
                >
                  {courseLanguage !== null && (
                    <option value="">{courseLanguageLabel}</option>
                  )}
                  {languages.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.name_native || l.name_en}
                    </option>
                  ))}
                </select>
              </label>

              {state === 'confirming' ? (
                <div
                  role="alertdialog"
                  aria-label={t('portal.test.confirmLabel')}
                  className="p-3 rounded-xl bg-navy/10 text-navy text-sm space-y-3"
                >
                  <p className="flex items-start gap-2">
                    <HelpCircle size={16} className="shrink-0 mt-0.5" />
                    {unansweredWarning(t, unanswered)}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button type="submit" className="btn-primary btn-sm">
                      {t('portal.test.sendAnyway')}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={() => setState('idle')}
                    >
                      {t('portal.test.backToTest')}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {cost === 'author' && (
                    <p className="text-sm text-ink-light">{t('portal.units.paidByAuthor')}</p>
                  )}
                  {cost === 'now_enough' && <CostCard nowEnough />}
                  {message && (
                    <div
                      ref={reveal}
                      className={`flex items-start gap-2 p-3 rounded-xl text-sm ${tone}`}
                    >
                      <Icon size={16} className="shrink-0 mt-0.5" />
                      {message}
                    </div>
                  )}
                  {cost === 'panel' ? (
                    <UnitsShortPanel text={t('portal.units.testNeedsPackage')} fileChosen={false} />
                  ) : (
                    <button
                      type="submit"
                      disabled={state === 'submitting'}
                      className="btn-primary"
                    >
                      {state === 'submitting' ? (
                        <Loader2 size={18} className="animate-spin" />
                      ) : (
                        <>
                          <Send size={16} />
                          {t('portal.test.send')}
                        </>
                      )}
                    </button>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
    </form>
  )
}
