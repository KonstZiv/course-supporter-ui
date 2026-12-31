import { useRef, useState } from 'react'
import { ApiError } from '../api/client'
import { composeRefusal, criteriaRefusal } from '../api/criteria'
import type { ComposePrice } from '../utils/composePrice'

// The window before a paid action of a model — composing criteria for a task or
// a section, writing a test's explanations: nothing is sent without a press in
// it, one press sends one request, and a price that has grown is shown before it
// may be pressed again.

/**
 * What a composing, a keeping or an order could not do. `taskNotReady` is also
 * what is busy with other work: each place gives its own words.
 */
export type ComposeProblem =
  | { kind: 'insufficientUnits'; short: { price: number; available: number } | null }
  | { kind: 'taskNotReady' }
  | { kind: 'noAccess' }
  | { kind: 'tooManyRequests' }
  | { kind: 'failed'; is5xx?: boolean }

export function composeProblemOf(err: unknown): ComposeProblem {
  if (!(err instanceof ApiError)) return { kind: 'failed' }
  const refusal = composeRefusal(err)
  if (refusal?.kind === 'insufficientUnits') return refusal
  if (err.status === 403) return { kind: 'noAccess' }
  if (err.status === 429) return { kind: 'tooManyRequests' }
  if (err.status === 422) {
    const coded = criteriaRefusal(err.body)
    if (coded?.kind === 'coded' && coded.code === 'TASK_NOT_READY') {
      return { kind: 'taskNotReady' }
    }
  }
  return { kind: 'failed', is5xx: err.status >= 500 }
}

export interface ComposeWindow<A> {
  action: A
  /** The number on the window's button, which the request carries. */
  price: ComposePrice
  /** The number shown before the server refused it as too low. */
  was: number | null
}

/** The state after a fresh read, as the window needs it. */
export interface ComposeFresh {
  /** The action's price now; null when the action is no longer offered. */
  price: ComposePrice | null
  composing: boolean
}

interface ComposeCalls<A> {
  /** Send the request and put its answer on the screen. */
  send: (
    action: A,
    shownPriceUnits: number | undefined,
  ) => Promise<ComposeProblem | null>
  /** Read the state again; null when it could not be read. */
  reread: (action: A) => Promise<ComposeFresh | null>
}

export function useComposeWindow<A>({ send, reread }: ComposeCalls<A>) {
  const [opened, setOpened] = useState<ComposeWindow<A> | null>(null)
  const [problem, setProblem] = useState<ComposeProblem | null>(null)
  const [busy, setBusy] = useState(false)
  // Set before the render that disables the button.
  const sending = useRef(false)

  const open = (action: A, price: ComposePrice) => {
    setProblem(null)
    setOpened({ action, price, was: null })
  }

  const close = () => {
    if (!sending.current) setOpened(null)
  }

  const fail = (next: ComposeProblem | null) => {
    setOpened(null)
    setProblem(next)
  }

  const priceChanged = async (
    action: A,
    shown: number | undefined,
    units: number | null,
  ) => {
    let price: ComposePrice | null =
      units === null ? null : { kind: 'priced', units }
    if (units === null) {
      const fresh = await reread(action)
      if (!fresh) return fail({ kind: 'failed' })
      price = fresh.price
    } else {
      // The button behind the window shows the new number too.
      void reread(action)
    }
    if (price?.kind !== 'priced') return fail(null)
    setOpened({ action, price, was: shown ?? null })
  }

  const confirm = async () => {
    if (!opened || sending.current) return
    sending.current = true
    setBusy(true)
    const { action, price } = opened
    const shown = price.kind === 'priced' ? price.units : undefined
    try {
      fail(await send(action, shown))
    } catch (err) {
      const refusal = composeRefusal(err)
      if (refusal?.kind === 'priceChanged') {
        await priceChanged(action, shown, refusal.price)
      } else if (refusal?.kind === 'busy') {
        const fresh = await reread(action)
        fail(fresh?.composing ? null : { kind: 'taskNotReady' })
      } else {
        fail(composeProblemOf(err))
      }
    } finally {
      sending.current = false
      setBusy(false)
    }
  }

  return { opened, busy, problem, setProblem, open, close, confirm }
}
