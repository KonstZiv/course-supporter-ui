import { useCallback, useEffect, useRef, useState } from 'react'
import { doorRefusal, portalApi, PortalApiError, refusedFiles } from '../api/portalClient'
import { useLanguage } from '../../i18n/LanguageContext'
import type { Language } from '../../i18n/languages'
import { submitErrorMessage } from '../submissionCodes'
import { useOnRecovery } from './useOnRecovery'
import { shortfallEstimate, type EstimateOutcome } from '../reviewCost'
import type { PortalPriceChanged, PortalReviewEstimate, PortalUnitsShortfall } from '../types'
import { failureOf } from './useReviewWait'
import { useOnVisible } from './useStudentOutlook'

function outcomeOf(language: Language, err: unknown): EstimateOutcome {
  if (err instanceof PortalApiError && err.status === 401) return { status: 'silent' }
  // The doors refuse the file: the words the submission would get.
  if (err instanceof PortalApiError && err.status === 422 && doorRefusal(err) !== null) {
    return { status: 'refused', message: submitErrorMessage(language, err), files: refusedFiles(err) }
  }
  return { status: 'failed' }
}

/** The units the student would pay by this estimate; null — none, or it is not known. */
function payable(e: PortalReviewEstimate): number | null {
  return e.charging_enabled && e.paid_by === 'self' ? e.price_units : null
}

interface EstimateState {
  outcome: EstimateOutcome
  // The last estimate answered, whatever file it was for: who pays and
  // whether charging is on do not depend on the file.
  last: PortalReviewEstimate | null
}

/**
 * The price of a review of ``taskId`` before it is sent: asked when the form
 * opens (no file) and whenever the chosen file or review language changes
 * (that file and language; no file again when it is removed). While ``file`` is
 * undefined — it is not ready, or cannot be sent — nothing is asked, and there is
 * no price. Only the answer to the LAST request counts — an older one that
 * arrives later is dropped.
 *
 * ``askAgain`` asks once more with the same file and language, once the units
 * the panel waited for have come; ``refused`` takes the server's 402 in place of the
 * estimate. ``refresh`` asks when the units have changed by themselves, a review having
 * settled its own, and quietly: what is on screen stands until there is an answer,
 * and if there is none. An old price is safe to send, for the server takes no more
 * than it. ``retry`` refreshes what could not be had, if asking again may help; so
 * do the tab coming back into view and the server being back.
 *
 * ``shown`` is the price the student is told, for the submission to name; null when
 * there is none on screen that they would pay. ``repriced`` takes the server's 409,
 * the price having grown since: its number, or, when it gave none, the price asked
 * for once more. Not if another file or language has been chosen since the work was
 * sent: that one has its own price.
 */
export function useReviewEstimate(
  taskId: string,
  file: File | null | undefined,
  responseLanguage: string | null,
) {
  const [state, setState] = useState<EstimateState>({
    outcome: { status: 'pending' },
    last: null,
  })
  // The number of the latest request; an answer to any other is stale.
  const latest = useRef(0)
  // That request failed, and asking again may help.
  const owed = useRef(false)
  // What the price on screen is of, or is to be.
  const about = useRef({ file, responseLanguage })
  const language = useLanguage()

  const ask = useCallback(
    (
      sent: File | null | undefined,
      sentLanguage: string | null,
      afterWait: boolean,
      quiet = false,
    ) => {
      const asked = ++latest.current
      owed.current = false
      if (!quiet) setState((s) => ({ ...s, outcome: { status: 'pending' } }))
      if (sent === undefined) return
      portalApi.estimateTask(taskId, sent, sentLanguage, quiet).then(
        (estimate) => {
          if (asked !== latest.current) return
          setState({ outcome: { status: 'ready', estimate, afterWait }, last: estimate })
        },
        (err: unknown) => {
          if (asked !== latest.current) return
          owed.current = failureOf(err, true) === 'awaited'
          const outcome = outcomeOf(language, err)
          setState((s) => {
            const stands = quiet && s.outcome.status !== 'pending' && outcome.status !== 'refused'
            return stands ? s : { ...s, outcome }
          })
        },
      )
    },
    [taskId, language],
  )

  useEffect(() => {
    const requests = latest
    about.current = { file, responseLanguage }
    ask(file, responseLanguage, false)
    return () => {
      requests.current++ // the form closed, or the file or language changed: drop the answer
    }
  }, [ask, file, responseLanguage])

  const askAgain = useCallback(
    () => ask(file, responseLanguage, true),
    [ask, file, responseLanguage],
  )

  const refresh = useCallback(
    () => ask(file, responseLanguage, false, true),
    [ask, file, responseLanguage],
  )
  const retry = useCallback(() => {
    if (owed.current) refresh()
  }, [refresh])
  useOnVisible(retry)
  useOnRecovery(retry)

  const refused = useCallback((shortfall: PortalUnitsShortfall) => {
    latest.current++ // the server has answered: no estimate in flight is newer
    setState((s) => {
      const estimate = shortfallEstimate(shortfall, s.last?.basis ?? null)
      return { outcome: { status: 'ready', estimate, afterWait: false }, last: estimate }
    })
  }, [])

  const { outcome, last } = state
  const shown = outcome.status === 'ready' ? payable(outcome.estimate) : null

  const repriced = (now: PortalPriceChanged) => {
    const { current } = about
    if (current.file !== file || current.responseLanguage !== responseLanguage) return
    if (now.price_units === null) return ask(file, responseLanguage, false)
    // An answer still on its way is no newer, and may be of before the price grew.
    if (last !== null) latest.current++
    setState((s) => {
      if (s.last === null) return s
      const estimate = {
        ...s.last,
        price_units: now.price_units,
        available_units: now.available_units ?? s.last.available_units,
      }
      return { outcome: { status: 'ready', estimate, afterWait: false }, last: estimate }
    })
  }

  return { outcome, last, shown, askAgain, refresh, retry, refused, repriced }
}
