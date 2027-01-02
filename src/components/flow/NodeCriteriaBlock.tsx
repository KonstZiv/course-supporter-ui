import { Loader2, RotateCcw } from 'lucide-react'
import { criteriaApi } from '../../api/criteria'
import { useComposeWindow } from '../../hooks/useComposeWindow'
import { useLanguage, useT } from '../../i18n/LanguageContext'
import type { MessageKey } from '../../i18n/translate'
import type { LetterContext } from '../../utils/contactAdmin'
import { composeLabel, composePriceOf } from '../../utils/composePrice'
import { composingFailed } from '../../utils/criteriaState'
import { formatNumber, formatUnits } from '../../utils/units'
import { ComposeDialog } from '../criteriaEditor/ComposeDialog'
import { ComposeProblemNotice } from '../criteriaEditor/ComposeProblemNotice'
import type { NodeCriteriaScope, NodeCriteriaView } from '../../types/api'

const ACTIONS: Record<NodeCriteriaScope, MessageKey> = {
  missing: 'panel.criteria.node.composeAll',
  changed: 'panel.criteria.node.updateAll',
}

function priceOf(view: NodeCriteriaView, scope: NodeCriteriaScope) {
  return composePriceOf(view.charging_enabled, view[scope]?.price_units)
}

interface NodeCriteriaBlockProps {
  nodeId: string
  view: NodeCriteriaView | null
  /** Read the section again; null when it could not be read. */
  read: () => Promise<NodeCriteriaView | null>
  expectComposing: (count: number) => void
  context: LetterContext
}

/**
 * The criteria of all the tasks of a section: how many lack them or have them
 * composed before the guide changed, and composing for all of those at once.
 * Nothing when there is nothing to say. Keyed by the section in the panel, so
 * another section starts with no window and no refusal.
 */
export function NodeCriteriaBlock({
  nodeId,
  view,
  read,
  expectComposing,
  context,
}: NodeCriteriaBlockProps) {
  const language = useLanguage()
  const t = useT()

  const compose = useComposeWindow<NodeCriteriaScope>({
    send: async (scope, shownPriceUnits) => {
      const answer = await criteriaApi.composeNode(
        nodeId,
        scope,
        shownPriceUnits,
      )
      if (answer.queued.length) expectComposing(answer.queued.length)
      const fresh = await read()
      return answer.queued.length === 0 && !fresh?.composing
        ? { kind: 'failed' }
        : null
    },
    reread: async (scope) => {
      const fresh = await read()
      return (
        fresh && {
          price:
            !fresh.composing && fresh[scope]?.count
              ? priceOf(fresh, scope)
              : null,
          composing: Boolean(fresh.composing),
        }
      )
    },
  })

  const tasks = view?.tasks ?? []
  const composing = view?.composing ?? 0
  const failed = composing ? 0 : tasks.filter(composingFailed).length
  const closed = tasks.some((task) => task.submissions_closed)
  const offers = (
    [
      [
        'missing',
        closed
          ? 'panel.criteria.node.missingClosed'
          : 'panel.criteria.node.missing',
      ],
      ['changed', 'panel.criteria.node.changed'],
    ] as const
  ).flatMap(([scope, text]) => {
    const count = view?.[scope]?.count ?? 0
    return view && !composing && count
      ? [{ scope, text, count, price: priceOf(view, scope) }]
      : []
  })

  const empty = !composing && !offers.length && !failed && !compose.problem
  const refresh = () => {
    compose.setProblem(null)
    void read()
  }

  return (
    <>
      {!empty && (
        <section
          aria-label={t('panel.criteria.node.heading')}
          className="p-4 border-b border-canvas-dark/30 space-y-3"
        >
          {compose.problem && (
            <ComposeProblemNotice
              problem={compose.problem}
              context={context}
              onClose={() => compose.setProblem(null)}
              onRefresh={refresh}
            />
          )}
          {composing > 0 && (
            <p role="status" className="flex gap-2 text-sm text-ink">
              <Loader2
                size={16}
                aria-hidden
                className="animate-spin text-navy shrink-0 mt-0.5"
              />
              {t('panel.criteria.node.composing', {
                n: formatNumber(language, composing),
              })}
            </p>
          )}
          {offers.map(({ scope, text, count, price }) => (
            <div key={scope} className="space-y-2">
              <p className="text-sm text-ink">
                {t(text, { n: formatNumber(language, count) })}
              </p>
              {price.kind === 'unknown' ? (
                <>
                  <p className="text-sm text-ink-light">
                    {t('panel.priceEstimate.failed')}
                  </p>
                  <button
                    type="button"
                    onClick={() => void read()}
                    className="btn-secondary btn-sm"
                  >
                    <RotateCcw size={14} />
                    {t('panel.criteria.refresh')}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={compose.busy}
                  onClick={() => compose.open(scope, price)}
                  className="btn-secondary btn-sm w-full justify-center"
                >
                  {composeLabel(language, t(ACTIONS[scope]), price)}
                </button>
              )}
            </div>
          ))}
          {failed > 0 && (
            <p className="text-sm text-ink">
              {t('panel.criteria.node.failed', {
                count: formatNumber(language, failed),
              })}
            </p>
          )}
        </section>
      )}

      {compose.opened && (
        <ComposeDialog
          opened={compose.opened}
          action={t(ACTIONS[compose.opened.action])}
          busy={compose.busy}
          onCancel={compose.close}
          onConfirm={() => void compose.confirm()}
        >
          <p>
            {t('panel.criteria.node.will', {
              count: formatNumber(
                language,
                view?.[compose.opened.action]?.count ?? 0,
              ),
            })}
            {compose.opened.price.kind === 'priced' &&
              ` ${t('panel.criteria.node.cost', {
                units: formatUnits(language, compose.opened.price.units),
              })}`}
          </p>
        </ComposeDialog>
      )}
    </>
  )
}
