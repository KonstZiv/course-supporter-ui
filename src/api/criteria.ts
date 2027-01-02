import { api, ApiError } from './client'
import type {
  CriteriaOverrideRequest,
  CriteriaView,
  NodeCriteriaComposeResponse,
  NodeCriteriaScope,
  NodeCriteriaView,
} from '../types/api'

export interface CriteriaCodedRefusal {
  code: string
  details: string
}

export interface CriteriaFieldValidationRefusal {
  index: number
  field: string
  loc: (string | number)[]
  msg?: string
  type?: string
}

export type CriteriaRefusal =
  | { kind: 'coded'; code: string; details: string }
  | {
      kind: 'validation'
      errors: CriteriaFieldValidationRefusal[]
    }

export const criteriaApi = {
  read: (documentId: string) =>
    api.get<CriteriaView>(`/api/v1/documents/${documentId}/criteria`),

  /**
   * `again` composes anew a list that is in force; `shownPriceUnits` is the
   * price the author saw — the server refuses when composing costs more.
   */
  compose: (
    documentId: string,
    {
      again,
      shownPriceUnits,
    }: { again: boolean; shownPriceUnits?: number },
  ) =>
    api.post<CriteriaView>(
      `/api/v1/documents/${documentId}/criteria/compose${query({
        again: again || undefined,
        shown_price_units: shownPriceUnits,
      })}`,
    ),

  /** Keep the list of the previous text of the task; free. */
  keep: (documentId: string) =>
    api.post<CriteriaView>(`/api/v1/documents/${documentId}/criteria/keep`),

  /** The tasks of a section and of its subsections. */
  readNode: (nodeId: string) =>
    api.get<NodeCriteriaView>(`/api/v1/nodes/${nodeId}/criteria`),

  composeNode: (
    nodeId: string,
    scope: NodeCriteriaScope,
    shownPriceUnits?: number,
  ) =>
    api.post<NodeCriteriaComposeResponse>(
      `/api/v1/nodes/${nodeId}/criteria/compose${query({
        scope,
        shown_price_units: shownPriceUnits,
      })}`,
    ),

  replace: (documentId: string, body: CriteriaOverrideRequest) =>
    api.put<CriteriaView>(`/api/v1/documents/${documentId}/criteria/override`, body),

  reset: (documentId: string) =>
    api.delete<CriteriaView>(`/api/v1/documents/${documentId}/criteria/override`),
}

/** The query of an address; parameters without a value are left out. */
function query(params: Record<string, string | number | boolean | undefined>) {
  const search = new URLSearchParams()
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined) search.set(name, String(value))
  }
  const text = search.toString()
  return text ? `?${text}` : ''
}

function objectOrNull(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

/**
 * Reader for 422 refusal responses from criteria endpoints:
 * 1. Coded refusal from criteria service: `{ detail: { code: string, details: string } }`
 * 2. Pydantic validation error array: `{ detail: [{ loc: ["body", "criteria", index, field, ...], msg, type }, ...] }`
 *
 * Returns null for any other body (e.g. 404 string `{ detail: "Document not found" }`, non-object, etc.).
 */
export function criteriaRefusal(body: unknown): CriteriaRefusal | null {
  const top = objectOrNull(body)
  if (!top) return null

  // 1. Coded refusal
  const detailObj = objectOrNull(top.detail)
  if (detailObj) {
    const { code, details } = detailObj
    if (typeof code === 'string' && typeof details === 'string') {
      return { kind: 'coded', code, details }
    }
  }

  // 2. Pydantic array
  if (Array.isArray(top.detail)) {
    const errors: CriteriaFieldValidationRefusal[] = []
    for (const item of top.detail) {
      const err = objectOrNull(item)
      if (!err || !Array.isArray(err.loc)) continue
      const loc = err.loc as (string | number)[]
      // Expected loc: ["body", "criteria", <index>, "<field>", ...]
      // We look for index at loc[2] and field at loc[3] when loc[0] === 'body' && loc[1] === 'criteria',
      // or extract numeric index and following string field from loc.
      let index = -1
      let field = ''
      if (loc[0] === 'body' && loc[1] === 'criteria' && typeof loc[2] === 'number') {
        index = loc[2]
        field = typeof loc[3] === 'string' ? loc[3] : ''
      } else {
        const numIdx = loc.findIndex((part) => typeof part === 'number')
        if (numIdx !== -1) {
          index = loc[numIdx] as number
          field = typeof loc[numIdx + 1] === 'string' ? (loc[numIdx + 1] as string) : ''
        }
      }
      errors.push({
        index,
        field,
        loc,
        msg: typeof err.msg === 'string' ? err.msg : undefined,
        type: typeof err.type === 'string' ? err.type : undefined,
      })
    }
    if (errors.length > 0) {
      return { kind: 'validation', errors }
    }
  }

  return null
}

/** A refusal to compose that says something about the price or the task. */
export type ComposeRefusal =
  /** ``short`` holds the numbers, when the answer names them. */
  | { kind: 'insufficientUnits'; short: { price: number; available: number } | null }
  /** Composing costs more than was shown; `price` is null when unknown. */
  | { kind: 'priceChanged'; price: number | null }
  /** The task is taken by other work. */
  | { kind: 'busy' }

/**
 * Reader of the 402 and 409 answers of the compose routes, whose `details` is
 * an object (the price) or a sentence. Null for anything else.
 */
export function composeRefusal(err: unknown): ComposeRefusal | null {
  if (!(err instanceof ApiError)) return null
  const detail = objectOrNull(objectOrNull(err.body)?.detail)
  const numbers = objectOrNull(detail?.details)
  const price = numbers?.price_units
  if (err.status === 402) {
    const available = numbers?.available_units
    // A 402 is about the units with or without the numbers.
    return {
      kind: 'insufficientUnits',
      short:
        typeof price === 'number' && typeof available === 'number'
          ? { price, available }
          : null,
    }
  }
  if (err.status === 409) {
    if (detail?.code === 'price_changed') {
      return {
        kind: 'priceChanged',
        price: typeof price === 'number' ? price : null,
      }
    }
    if (detail?.code === 'GENERATION_IN_PROGRESS') return { kind: 'busy' }
  }
  return null
}
