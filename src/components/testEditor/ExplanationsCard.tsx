import { useEffect, useId, useRef } from 'react'
import { Loader2, RotateCcw } from 'lucide-react'
import { ApiError } from '../../api/client'
import { testsApi } from '../../api/tests'
import { useComposeWindow } from '../../hooks/useComposeWindow'
import {
  isWriting,
  type useTestExplanations,
} from '../../hooks/useTestExplanations'
import { useLanguage, useT } from '../../i18n/LanguageContext'
import type { MessageKey } from '../../i18n/translate'
import { composeLabel, composePriceOf } from '../../utils/composePrice'
import type { LetterContext } from '../../utils/contactAdmin'
import { languageDisplayName } from '../../utils/languages'
import { formatUnits } from '../../utils/units'
import { ComposeDialog } from '../criteriaEditor/ComposeDialog'
import { ComposeProblemNotice } from '../criteriaEditor/ComposeProblemNotice'
import type {
  TestExplanationLanguage,
  TestExplanationsView,
} from '../../types/api'

const STATUS_WORDS: Record<string, MessageKey> = {
  none: 'panel.testExplanations.status.none',
  in_progress: 'panel.testExplanations.status.inProgress',
  ready: 'panel.testExplanations.status.ready',
  failed: 'panel.testExplanations.status.failed',
}

function statusWords(entry: TestExplanationLanguage): MessageKey {
  if (
    entry.status === 'failed' &&
    entry.failure_code === 'insufficient_units'
  ) {
    return 'panel.testExplanations.status.insufficientUnits'
  }
  return STATUS_WORDS[entry.status] ?? 'panel.testExplanations.status.unknown'
}

/** The order a language offers, or null when there is nothing to order. */
function orderWords(entry: TestExplanationLanguage): MessageKey | null {
  if (entry.status === 'none') return 'panel.testExplanations.order'
  if (entry.status === 'failed') return 'panel.testExplanations.orderAgain'
  return null
}

function priceOf(view: TestExplanationsView, entry: TestExplanationLanguage) {
  return composePriceOf(view.charging_enabled, entry.price_units)
}

/** What the window orders, with the words of the button that opened it. */
interface Order {
  code: string
  words: MessageKey
}

interface ExplanationsCardProps {
  documentId: string
  explanations: ReturnType<typeof useTestExplanations>
  /** The draft differs from the published version the explanations are of. */
  unpublishedChanges: boolean
  checkRunning: boolean
  context: LetterContext
}

/**
 * The explanations of the published test by language, and ordering those that
 * are missing, at a price the author sees first. Nothing for a test not
 * published or explained by its author. Keyed by the test, so another one
 * starts with no window and no refusal.
 */
export function ExplanationsCard({
  documentId,
  explanations,
  unpublishedChanges,
  checkRunning,
  context,
}: ExplanationsCardProps) {
  const language = useLanguage()
  const t = useT()
  const id = useId()
  const { view, read, accept } = explanations
  const nameOf = (code: string) => languageDisplayName(code, language)

  const order = useComposeWindow<Order>({
    send: async ({ code }, shownPriceUnits) => {
      try {
        accept(
          await testsApi.orderExplanations(documentId, code, shownPriceUnits),
        )
        return null
      } catch (err) {
        // What is offered has changed: the fresh state says how.
        if (err instanceof ApiError && err.status === 422) {
          return (await read()) ? null : { kind: 'failed' }
        }
        // The order may have been taken although its answer was lost, and a
        // test that is gone takes the card with it.
        const stale =
          !(err instanceof ApiError) ||
          err.status === 404 ||
          err.status >= 500
        if (stale) void read()
        throw err
      }
    },
    reread: async ({ code }) => {
      const fresh = await read()
      if (!fresh) return null
      const entry = fresh.languages.find((item) => item.language === code)
      const writing = isWriting(fresh)
      return {
        price:
          entry && orderWords(entry) && !writing ? priceOf(fresh, entry) : null,
        composing: writing,
      }
    },
  })

  // An ordered language loses its button: focus must not be left on the page.
  const heading = useRef<HTMLHeadingElement>(null)
  const wasOpen = useRef(false)
  const windowOpen = order.opened !== null
  useEffect(() => {
    if (wasOpen.current && !windowOpen) {
      if (document.activeElement === document.body) heading.current?.focus()
    }
    wasOpen.current = windowOpen
  }, [windowOpen])

  if (!view || view.version === null || view.explained_by_author) return null

  const writing = isWriting(view)
  const blocked = writing || checkRunning
  const offered = view.languages.some(orderWords)
  const opened = order.opened

  return (
    <section aria-labelledby={`${id}-heading`} className="card p-6 space-y-4">
      <div>
        <h2
          ref={heading}
          id={`${id}-heading`}
          tabIndex={-1}
          className="font-display text-lg text-ink"
        >
          {t('panel.testExplanations.heading')}
        </h2>
        <p className="text-sm text-ink-light mt-1">
          {t('panel.testExplanations.lead')}
        </p>
      </div>

      {order.problem && (
        <ComposeProblemNotice
          problem={order.problem}
          context={context}
          words={{ taskNotReady: 'panel.testExplanations.busy' }}
          onClose={() => order.setProblem(null)}
          onRefresh={() => {
            order.setProblem(null)
            void read()
          }}
        />
      )}

      <ul className="divide-y divide-canvas-dark/60">
        {view.languages.map((entry) => {
          const name = nameOf(entry.language)
          const words = orderWords(entry)
          const price = priceOf(view, entry)
          return (
            <li
              key={entry.language}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
            >
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-ink">
                  <span className="font-medium break-words">{name}</span>
                  {entry.course_language && (
                    <span className="text-xs text-ink-muted border border-canvas-dark rounded-full px-2 py-0.5">
                      {t('panel.testExplanations.courseLanguage')}
                    </span>
                  )}
                </p>
                <p className="text-sm text-ink-light">
                  {t(statusWords(entry))}
                </p>
              </div>
              {words &&
                (price.kind === 'unknown' ? (
                  <div className="space-y-1">
                    <p className="text-sm text-ink-light">
                      {t('panel.priceEstimate.failed')}
                    </p>
                    <button
                      type="button"
                      onClick={() => void read()}
                      className="btn-secondary btn-sm"
                      aria-label={`${t('panel.criteria.refresh')}: ${name}`}
                    >
                      <RotateCcw size={14} />
                      {t('panel.criteria.refresh')}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={blocked || order.busy}
                    onClick={() =>
                      order.open({ code: entry.language, words }, price)
                    }
                    className="btn-secondary btn-sm"
                    aria-label={`${composeLabel(language, t(words), price)}: ${name}`}
                    aria-describedby={blocked ? `${id}-busy` : undefined}
                  >
                    {composeLabel(language, t(words), price)}
                  </button>
                ))}
            </li>
          )
        })}
      </ul>

      {writing && (
        <p role="status" className="flex gap-2 text-sm text-ink">
          <Loader2
            size={16}
            aria-hidden
            className="animate-spin text-navy shrink-0 mt-0.5"
          />
          {t('panel.testExplanations.writing')}
        </p>
      )}
      {blocked && offered && (
        <p id={`${id}-busy`} className="text-sm text-ink-light">
          {t('panel.testExplanations.busy')}
        </p>
      )}

      {opened && (
        <ComposeDialog
          opened={opened}
          action={t(opened.action.words)}
          title={t('panel.testExplanations.windowTitle', {
            language: nameOf(opened.action.code),
          })}
          priceChanged="panel.testExplanations.priceChanged"
          busy={order.busy}
          onCancel={order.close}
          onConfirm={() => void order.confirm()}
        >
          <p>
            {[
              t('panel.testExplanations.will'),
              opened.price.kind === 'priced' &&
                t('panel.testExplanations.cost', {
                  n: formatUnits(language, opened.price.units),
                }),
              t('panel.testExplanations.again'),
            ]
              .filter(Boolean)
              .join(' ')}
          </p>
          {unpublishedChanges && (
            <p>{t('panel.testExplanations.unpublished')}</p>
          )}
        </ComposeDialog>
      )}
    </section>
  )
}
