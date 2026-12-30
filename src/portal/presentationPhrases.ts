// What the portal SAYS about an attempt, given what the server said about it
// (mentor-rebuild task 03).
//
// The server answers once — five states and a reason code — and the tree, the
// attempts list and the review detail all read that one answer. This module is
// the words for it. The portal no longer groups lifecycle statuses of its own
// (``statusBucket`` is gone): the rule lived in two repositories and they could
// drift, which is exactly what made "не схоже на спробу" reach a student as
// "Помилка" in the tree while the attempts list said the right thing.
//
// Three layers answer a refused attempt, in this order — unchanged from the
// doors pass, only the middle one is now keyed on the STATE rather than on the
// delivery status:
//   1. the article for the reason code (rejectionReasons.ts), when there is one
//   2. the phrase for the state, below
//   3. that module's own generic
// So a code this build has never heard of still gets a true sentence, and a
// state it has never heard of still gets one.

import { localeOf, type Language } from '../i18n/languages'
import { translate, type MessageKey } from '../i18n/translate'
import type { PortalPresentation, PortalPresentationState } from './types'
import { articlePhrase, reasonArticle, UNKNOWN_REASON } from './rejectionReasons'

// The short label on a chip or a badge — a state, in as few words as fit.
const STATE_LABEL: Record<PortalPresentationState, MessageKey> = {
  not_opened: 'portal.state.label.notOpened',
  not_an_attempt: 'portal.state.label.notAnAttempt',
  awaiting_funds: 'portal.state.label.awaitingFunds',
  in_progress: 'portal.state.label.inProgress',
  reviewed: 'portal.state.label.reviewed',
}

// The sentence, where a chip is not enough — the review panel, mostly.
//
// ``not_an_attempt`` keeps the wording ratified in the doors pass, word for
// word: it says more than any article keyed on the code could, which is why
// ``mismatch`` deliberately has no article.
const STATE_PHRASE: Record<PortalPresentationState, MessageKey> = {
  not_opened: 'portal.state.phrase.notOpened',
  not_an_attempt: 'portal.state.phrase.notAnAttempt',
  // The student's own units; the author's have their article
  // (``awaiting_author_funds``), which the code reaches first.
  awaiting_funds: 'portal.state.phrase.awaitingFunds',
  in_progress: 'portal.state.phrase.inProgress',
  reviewed: 'portal.state.phrase.reviewed',
}

// Tone per state, so a chip in the tree and a chip in the list cannot drift
// apart either. ``reviewed`` carries no tone of its own — the verdict does.
const STATE_TONE: Record<PortalPresentationState, string> = {
  not_opened: 'bg-coral-pale text-coral',
  not_an_attempt: 'bg-amber-pale text-amber-dark',
  awaiting_funds: 'bg-amber-pale text-amber-dark',
  in_progress: 'bg-amber-pale text-amber-dark',
  reviewed: 'bg-forest-pale text-forest',
}

// Last resort for a state this build does not know: the server may be newer.
// Saying something true and useless beats saying nothing, and beats guessing.
const UNKNOWN_STATE_LABEL: MessageKey = 'portal.state.label.unknown'

export function stateLabel(language: Language, state: string): string {
  return translate(language, STATE_LABEL[state as PortalPresentationState] ?? UNKNOWN_STATE_LABEL)
}

// The label of an attempt, where the reason says more than the state: a review
// waiting for the AUTHOR's units is not paused by anything the student did.
const REASON_LABEL: Record<string, MessageKey> = {
  awaiting_author_funds: 'portal.state.label.awaitingAuthorFunds',
}

/**
 * The label for the server's whole answer — the state's, unless the reason
 * code has one of its own. The tone stays the state's (``stateTone``).
 */
export function presentationLabel(language: Language, presentation: PortalPresentation): string {
  const { state, reason_code: code } = presentation
  const reasonLabel = code !== null ? REASON_LABEL[code] : undefined
  return reasonLabel ? translate(language, reasonLabel) : stateLabel(language, state)
}

export function stateTone(state: string): string {
  return STATE_TONE[state as PortalPresentationState] ?? 'bg-canvas-dark text-ink-muted'
}

// The full sentence for an attempt: the code's article if this build has one,
// else the state's phrase, else the generic. Never the backend's message — that
// is not on the contract and DD-6-D forbids it.
export function presentationPhrase(language: Language, presentation: PortalPresentation): string {
  const { state, reason_code: code } = presentation
  const article = code ? reasonArticle(code) : null
  if (article) return articlePhrase(language, article)
  const phrase = STATE_PHRASE[state as PortalPresentationState]
  return phrase ? translate(language, phrase) : articlePhrase(language, UNKNOWN_REASON)
}

/** When an attempt was sent, as the reader's language writes it. */
export function attemptDate(language: Language, iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString(localeOf(language), { dateStyle: 'short', timeStyle: 'short' })
}

// Does this state mean "there is a review to fetch"? The one question the
// review panel still has to ask about a state, and it asks it here rather than
// comparing strings at the call site.
export function isReviewed(state: string): boolean {
  return state === 'reviewed'
}

/** Is the attempt still "under review" — is there nothing newer to say of it than that? */
export function isUnderReview(state: string): boolean {
  return state === 'in_progress'
}
