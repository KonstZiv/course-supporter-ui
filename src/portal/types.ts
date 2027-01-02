// Wire types for the student portal (Phase 6 / T4b). Physically isolated
// from the author app's ``src/types/api.ts`` (ratify Q2): the portal is a
// separate SPA, its types live under ``src/portal/``. The single-source-of-
// type-truth discipline holds *within* each application, not across them.
//
// Mirrors the backend Pydantic schemas (``PortalLoginRequest`` /
// ``PortalLoginResponse`` / ``PortalMeResponse``); UUIDs cross the wire as
// strings.

export interface PortalLoginRequest {
  tenant_id: string
  login: string
  password: string
}

export interface PortalLoginResponse {
  access_token: string
  token_type: string
  student_id: string
  display_name: string | null
  // The language of the pages the student chose (ISO 639-3: "eng"), or null
  // while they have not chosen.
  interface_language: string | null
}

export interface PortalMe {
  student_id: string
  tenant_id: string
  login: string
  display_name: string | null
  // R3 (password-recovery): the recovery-email state feeding the home section.
  // ``recovery_email`` is null until the student sets one; ``confirmed`` flips
  // false → true only after the confirm-link is redeemed (changing the email
  // resets it to false).
  recovery_email: string | null
  recovery_email_confirmed: boolean
  // The language this student last asked a review in (ISO 639-3), null until
  // they ask for one. Written server-side on a submission that names a
  // language. The review-language field no longer opens on it: its default
  // is the language of the pages (Г-1 §5).
  preferred_language: string | null
  // As on the sign-in answer: the language of the pages, or null.
  interface_language: string | null
}

// ``PUT /api/v1/portal/me/interface-language``: the server takes a two- or
// three-letter code and answers with what it now keeps, in three letters.
export interface PortalInterfaceLanguageRequest {
  language: string
}

export interface PortalInterfaceLanguage {
  interface_language: string
}

// Response of ``GET /api/v1/portal/languages`` — the whitelist the review-
// language field offers. Shape-identical to the author app's
// ``AllowedLanguagesResponse`` in ``src/types/api.ts``, and deliberately NOT
// imported from there: ``src/portal/`` is a separate entry with a separate
// client, and it imports nothing from the author's type file today. Reaching
// across would pull the author bundle's module graph into the portal for one
// interface.
export interface PortalLanguageEntry {
  code: string
  name_en: string
  // What the language calls itself. The backend reads these from CLDR and
  // serves one for every language on its list; the type stays nullable
  // because the contract allows null, and ``name_en`` is the fallback.
  name_native: string | null
}

export interface PortalLanguagesResponse {
  items: PortalLanguageEntry[]
  total: number
}

// --- c2: materials-listing (T4a) + media descriptor (T3) ---
// Mirror the backend Portal* schemas verbatim. ``source_type`` crosses the
// wire as a free ``str``; we narrow to the documented union for the render
// matrix, but the material render is a TOTAL function with a default branch
// (corrective 1) so an unexpected value never yields an empty step.

export interface PortalCourseListItem {
  id: string
  title: string
}

// The rule that decided a verdict, as the review recorded it. A work scored
// above ``threshold`` may still not pass: ``required_unmet`` says that is
// because of what its author made mandatory.
export interface PortalPassRule {
  threshold: number
  required_unmet: boolean
}

export interface PortalVerdict {
  passed: boolean
  correctness: string
  // Null for a test and for a review from before the rule was recorded; absent
  // from an older backend. The number is never guessed here.
  pass_rule?: PortalPassRule | null
}

export interface PortalAttemptResult {
  score: number | null
  verdict: PortalVerdict | null
}

// What to SAY about an attempt (mentor-rebuild task 03). The server's single
// answer, carried identically by the tree, the attempts list and the detail —
// so the interface no longer keeps its own copy of the rule and the three can
// no longer phrase the same attempt differently (DD-SP-AS).
//
// Five states, because that is how many different things a student can be told.
// Which of the ten stored lifecycle milestones it was is internal and stays so
// — the raw ``status`` still crosses the wire for whoever already reads it, but
// nothing in the portal decides anything from it any more.
export type PortalPresentationState =
  | 'not_opened'
  | 'not_an_attempt'
  | 'awaiting_funds'
  | 'in_progress'
  | 'reviewed'

export interface PortalPresentation {
  state: PortalPresentationState
  // A service key, not a sentence: this side picks the words. Null where the
  // state is the whole answer.
  reason_code: string | null
}

export interface PortalSubmissionOverlay {
  // The same answer the attempts list carries for the LATEST attempt. Null when
  // there are no attempts, and only then.
  presentation: PortalPresentation | null
  last: PortalAttemptResult | null
  best: PortalAttemptResult | null
}

export type PortalMaterialKind = 'material' | 'task'
export type PortalSourceType =
  | 'video'
  | 'presentation'
  | 'text'
  | 'web'
  | 'audio'
  | 'code'
  | 'data'

// KD18 P5: the active base descriptor for a project task. ``state='ready'``
// describes the active (latest READY) version — the student may submit and
// ``snapshot_hash`` is the auto-echo source; ``pending`` / ``failed`` means the
// latest version is not usable yet (submit blocked, ``snapshot_hash`` null). A
// project task with NO base attached carries ``base = null`` on the item — a
// DISTINCT state (submit allowed, everything new), never a non-ready ``state``.
export type PortalTaskBaseState = 'pending' | 'ready' | 'failed'

export interface PortalTaskBase {
  version: number
  snapshot_hash: string | null
  state: PortalTaskBaseState
}

export interface PortalMaterialItem {
  id: string
  kind: PortalMaterialKind
  label: string
  // What a reading material is about, from its summary; null for a task and
  // without a summary. Optional: an older backend does not send it.
  description?: string | null
  source_type: PortalSourceType
  order: number
  // KD18 P5: assignment type (e.g. ``project``) when kind=task; null for a
  // material. ``base`` is the active base descriptor for a project task WITH a
  // base; null for a base-less project task, a non-project task, or a material.
  task_type: string | null
  base: PortalTaskBase | null
  overlay: PortalSubmissionOverlay | null
  // Task 07 (DD-SP-BD): true when this task is a test answered with the test
  // form — the questions of ``GET /portal/tasks/{id}/test`` instead of a file
  // upload. Optional on purpose: a backend from before task 07 does not send
  // it, and the file form must then stay. The server sends ``false`` for every
  // other document, and for a test while tests are still answered with a file.
  test_form?: boolean
  // What the step is for, in its author's word: a code (``purpose.ts``). Null —
  // the author did not say. This and the rest are optional: an older backend
  // does not send them.
  purpose?: string | null
  // Whether the student has opened the document. Always false for a test written
  // in the system: its ``overlay`` says where the student stands with it.
  opened?: boolean
  // What the step is before it is opened; null — the server does not know.
  // ``pass_threshold``: the score that passes a task, whole percent; null for a
  // test whose author set none.
  pass_threshold?: number | null
  duration_sec?: number | null
  slide_count?: number | null
  question_count?: number | null
  // False — a task that takes no works yet: its author has not had the criteria
  // composed. A submission is then a 409 ``criteria_not_ready``.
  accepts_submissions?: boolean
  // The data files of a task answered with a file; they are not steps. A data file
  // with no task before it is a step, ``source_type`` "data".
  files?: PortalMaterialFile[]
}

// A file a student's program reads: ``GET /portal/materials/{id}`` gives its link.
export interface PortalMaterialFile {
  id: string
  label: string
  // The name it is saved under; null — the server does not know it.
  filename: string | null
}

export interface PortalMaterialTreeNode {
  id: string
  title: string
  order: number
  // Step Д: the COURSE language (ISO 639-3), set on the ROOT of the tree and
  // null on every child. Not a per-node value — a child's own column is
  // nullable dead data server-side, so the backend deliberately projects null
  // there rather than inviting "this section has no language". Read at the
  // root by the submission form, which is the only consumer.
  default_language: string | null
  documents: PortalMaterialItem[]
  children: PortalMaterialTreeNode[]
}

export type PortalMediaKind = 'external' | 'file' | 'slides'

export interface PortalMediaResponse {
  kind: PortalMediaKind
  url: string | null
  slide_urls: string[] | null
}

// KD18 P5: presigned download of a project task's active base ORIGINAL archive
// (GET /portal/tasks/{id}/base). Served on demand so the tree descriptor stays
// cheap — no presigned URL is baked into every task node (D2 option B). The
// active base is the latest READY version; a task with no READY base yields a
// distinct 404 ("No base is available for this task yet.").
export interface PortalBaseDownload {
  original_url: string
}

// --- c3a: submission act (POST /portal/tasks/{id}/submissions) ---
// Response is minimal (status 202): the submission id + lifecycle status, plus
// a duplicate flag — true when an identical file for this task was already
// submitted and terminal (no new attempt was created).

export interface PortalSubmitResponse {
  submission_id: string
  status: string
  duplicate: boolean
}

// --- Task 07: a test answered with its answers ---
// Mirrored verbatim against a fresh OpenAPI snapshot of backend main
// (``5004d75``), identical to the live contract. The structure route carries
// nothing of the key — not the right options, not how many there are, no
// explanation — so no field here could show one.

// One option of a question, as the test prints it.
export interface TestStructureOption {
  label: string
  text: string
}

// One question, with its options in the order the test lists them.
export interface TestStructureQuestion {
  number: string
  text: string
  options: TestStructureOption[]
}

// GET /portal/tasks/{id}/test. ``version`` goes back as ``test_version`` with
// the answers. ``accepting_answers`` is false while tests are still answered
// with a file, or while the author's key does not apply to this version: the
// test can be read then, but not answered.
export interface TestStructureResponse {
  version: string
  accepting_answers: boolean
  questions: TestStructureQuestion[]
}

// POST /portal/tasks/{id}/test-submissions → 202 with ``PortalSubmitResponse``.
// ``answers`` maps a question number to the labels ticked; a question left out
// is not refused, it counts as answered wrong. Without ``test_version`` the
// answers are taken for the current version; a stale one is refused with
// ``TEST_VERSION_CHANGED``. The same answers sent twice are two attempts.
export interface PortalTestSubmitRequest {
  answers: Record<string, string[]>
  test_version?: string | null
  response_language?: string | null
  student_note?: string | null
}

// A door's refusal, as it crosses the wire: FastAPI nests an HTTPException's
// detail under ``detail``, and a door that names its reason puts this OBJECT
// there, where other refusals put a string. ``code`` is what the portal picks
// its words by; ``details`` is the server's English fallback and is never
// shown to a student (DD-SP-D).
export interface PortalDoorRefusal {
  code: string
  details: string | null
}

// --- c3b: read-path (own attempts list + review detail) ---
// Mirror the backend curated slice verbatim. ``status`` crosses the wire as the
// RAW lifecycle milestone (received / safety_ok / sanity_ok / reviewing /
// completed / delivered / rejected / mismatch / failed) — bucketed FE-side via
// ``statusBucket``. The internal trace (review_result beyond verdict /
// safety_result / sanity_result / error_message) is NEVER in the contract.

// Why an attempt was refused, and which of its files the checker did not read.
// Both are new with the submission-doors pass: the read-path used to carry the
// status alone, so the interface had to infer a "why" from it and could say
// nothing at all about files it had skipped inside an archive.
//
// ``code`` and ``reason`` stay free ``string`` and are deliberately NOT narrowed
// to a union of the codes known today. They are the backend's open vocabularies
// (every ``ErrorCategory`` value, plus the ``mismatch`` status), the phrase
// dictionaries are total by construction — an unknown key falls through to the
// next layer — and a union here would break the build on each new backend code
// while promising an exhaustiveness the wire does not actually have.
export interface PortalRejection {
  code: string
  // The short curated specific the phrase cannot know by itself — today the
  // original filename. NEVER the backend's internal message (DD-6-D).
  details: string | null
}

export interface PortalNotOpened {
  // Name of the file inside the archive.
  path: string
  // The same code vocabulary as ``PortalRejection``, so one dictionary serves
  // both surfaces.
  reason: string
  size: number
}

export interface PortalSubmissionListItem {
  id: string
  status: string
  // What to say about this attempt (mentor-rebuild task 03), beside ``status``
  // and never instead of it.
  presentation: PortalPresentation
  score: number | null
  verdict: PortalVerdict | null
  created_at: string
  original_filename: string | null
  // Carried on the LIST item as well as the detail, so a refused attempt
  // explains itself from the row already in hand — the review detail's error
  // branch stays fetch-free (DD-6-D). ``not_opened`` is filled on a PASSING
  // attempt too: a review that quietly rested on part of the work is the thing
  // it exists to prevent.
  rejection: PortalRejection | null
  not_opened: PortalNotOpened[]
  // How the submitted file was read (step Г2 §1.2). Three values, three
  // different facts: ``utf-8`` (decoded directly — the ordinary case), another
  // encoding name (recovery established one and the review was written from
  // that reading), or null (the question does not apply — an archive recovers
  // its members individually, a document arrives already decoded). Carried on
  // the LIST row like ``not_opened``, because the error and pending branches of
  // the review detail render without fetching (DD-6-D).
  recovered_encoding: string | null
  // Which attempt at the task this is: 1 for the first reviewed attempt, null
  // for a submission made before attempts were counted (mentor-rebuild task 13,
  // K5). On the list row and, through ``extends``, on the detail — the backend
  // carries it on both.
  attempt_no: number | null
}

// KD18 P5: I2 delta receipt — counters + staleness for a project submission,
// derived on read (the DB stores manifests, not counts; compute_delta is
// BE-only). Null on the detail for a non-project submission (no delta concept),
// a DISTINCT state from an all-zero delta. ``is_stale`` is a signal, not a
// blocker (a newer READY base exists than the one built on). The hygiene level
// (normalizer-excluded new files) is deliberately NOT surfaced.
export interface PortalDeltaReceipt {
  changed: number
  new: number
  deleted: number
  base_version: number | null
  latest_version: number | null
  is_stale: boolean
}

// Detail adds the rendered review markdown (null until reviewed) and, for a
// project submission, the I2 delta receipt (null otherwise). Same curated
// slice otherwise — still no internal trace.
export interface PortalSubmissionDetail extends PortalSubmissionListItem {
  review_markdown: string | null
  structure: ReviewStructureV1 | null
  delta: PortalDeltaReceipt | null
  own_feedback: FeedbackTouch | null
  // Notification 6.3 (BIL-E): the review cost more than the units held for it,
  // and the platform took the rest. Null otherwise, and always when the author
  // pays. Optional, as the server's schema has it (a default, not required).
  // The portal reads this field but does not show it (operator, 20.12).
  billing_note?: PortalBillingNote | null
}

// ``PortalBillingNote`` of the backend. One kind today. Kept because the
// server sends it; no screen of the portal shows it (operator, 20.12).
export interface PortalBillingNote {
  kind: 'cost_over_reserve'
  // F: what the review cost, in units.
  cost_units: number
  // B: what the student was charged — the reserve.
  charged_units: number
}

// --- What the student says about a review (mentor-rebuild task 05) ---
// Mirrored verbatim against a fresh OpenAPI snapshot of the backend branch.
// Both vocabularies are CLOSED on the server: a third value would arrive as a
// string this build does not know, so the narrow types are the contract and not
// a convenience.

export type FeedbackKind = 'touch'
export type FeedbackValue = 'helped' | 'not_helped'

// The answer as the server serves it back — from the touch route itself and,
// on the next read, from the submission detail. One shape for both, which is
// why the server's model is not named after either surface.
//
// ``updated_at`` is the time of the CURRENT answer: a repeat touch replaces the
// previous one rather than adding a second, and the time moves with it.
export interface FeedbackTouch {
  kind: FeedbackKind
  value: FeedbackValue
  updated_at: string
}

// The body of a touch from the portal. ``kind`` is sent although the vocabulary
// has one member: the server spells it out for the same reason, and a body that
// omits it today would have to start naming it the day a second kind arrives.
export interface PortalTouchRequest {
  kind: FeedbackKind
  value: FeedbackValue
}

// --- The review as data (mentor-rebuild task 04) ---
// Mirrors the backend models verbatim against a fresh OpenAPI snapshot. No
// screen reads these yet: the review is still shown as ``review_markdown``,
// and building the page out of the structure is a later task. They are here
// because the contract carries them, and a type that lags the contract is how
// a field arrives unnoticed.
//
// ``structure`` is null on a review written before the rebuild and on every
// review but a test's: since task 07 a test's review carries one, with its
// ``test`` section, and no other stage writes one yet.

// Where in the material a remark or a course link points. The five kinds are
// closed on the server (``audio`` came with the course links of task 10: a
// recording is not a video); a sixth would arrive as a string this build does
// not know.
export type ReviewPositionKind = 'video' | 'audio' | 'slide' | 'paragraph' | 'file'

export interface ReviewPosition {
  kind: ReviewPositionKind
  value: string
}

// Something to read: an outside link, or a course link to a place in the
// course (task 10). An outside link has its ``url``. A course link has none —
// its address in the portal is built from ``segment_id`` — and may carry where
// in the material (``position``), a few words of the fragment for the portal
// to show (``excerpt``) and ``later_in_course`` when the fragment comes later
// in the course than the task. The four task-10 keys are absent from a review
// stored before them.
export interface ReviewReference {
  title: string
  url: string | null
  position?: ReviewPosition | null
  excerpt?: string | null
  segment_id?: string | null
  later_in_course?: boolean
}

// One remark, in the contrasting form: what is wrong, why it matters, what to
// do, where to read. The first three are always present.
export interface ReviewRemark {
  what: string
  why: string
  todo: string
  read: ReviewReference[]
  position: ReviewPosition | null
  item_id?: string | null
}

// Task 12a: Comments and replies on review remarks
export type RemarkCommentAuthor = 'student' | 'mentor'

export type RemarkCommentKind =
  | 'question'
  | 'objection'
  | 'comment'
  | 'answer'

export interface RemarkComment {
  id: string
  submission_id: string
  item_id: string
  parent_id: string | null
  author: RemarkCommentAuthor
  kind: RemarkCommentKind
  body: string
  created_at: string
  answered_in_submission_id: string | null
}

export interface RemarkThread {
  item_id: string
  comments: RemarkComment[]
}

export interface RemarkThreads {
  accepting_replies: boolean
  threads: RemarkThread[]
}

export interface CreateRemarkComment {
  item_id: string
  body: string
  parent_id?: string | null
}

export type ReviewReplyKind = 'question' | 'objection' | 'comment'

export interface ReviewReply {
  kind: ReviewReplyKind
  said: string
  answer: string
}

// Which branch of a criteria list's pass rule decided (2026-11-12). Closed on
// the server: ``author_musts_*`` — the author approved a list with mandatory
// criteria; ``no_author_musts_*`` — the list is the automatic check's, or the
// author's without mandatory criteria.
export type ReviewPassBasis =
  | 'author_musts_met'
  | 'author_musts_unmet'
  | 'author_musts_below_threshold'
  | 'no_author_musts_passed'
  | 'no_author_musts_failed'

// The pass rule as it decided a verdict: the branch and the two numbers its
// phrase names — the work's score and that branch's threshold, whole percent.
export interface ReviewPassRule {
  basis: ReviewPassBasis
  score: number
  threshold: number
}

// ``why`` is null on a test's verdict — the score is its reason (task 07,
// decision 20); every other verdict carries one. ``rule`` is the pass rule of
// a criteria list as it decided this verdict; the key is absent from a test's
// verdict and from every review stored before the rule (2026-11-12).
export interface ReviewVerdict {
  passed: boolean
  why: string | null
  rule?: ReviewPassRule
}

// What was established by running the work, and what by reading it. Either
// list may be empty, but the server refuses a section where both are.
export interface ReviewVerification {
  by_run: string[]
  by_reading: string[]
}

// A test's result, question by question (task 07). A right answer is its
// verdict alone; a wrong one adds the correct options as the student saw them
// and the explanation shown — null when there is none.
export interface ReviewTestOption {
  label: string
  text: string
}

export interface ReviewTestQuestion {
  number: string
  correct: boolean
  correct_answer: ReviewTestOption[] | null
  explanation: string | null
}

// ``explanations_in_course_language`` is true when an explanation shown is in
// the course language rather than the review's; ``retry_offer`` when the pass
// mark was missed.
export interface ReviewTestSection {
  score: number
  questions: ReviewTestQuestion[]
  explanations_in_course_language: boolean
  retry_offer: boolean
}

// The whole review. ``language`` is the ISO 639-3 code it is written in, and
// it is part of the review rather than something the reader chooses.
export interface ReviewStructureV1 {
  schema_version: string
  language: string
  verdict: ReviewVerdict | null
  test: ReviewTestSection | null
  fixed: ReviewRemark[]
  new_remarks: ReviewRemark[]
  open: ReviewRemark[]
  broken: ReviewRemark[]
  mentor_voice: string | null
  replies: ReviewReply[]
  verification: ReviewVerification | null
  progress: string | null
  // The number of the student's earlier attempt this review repeats: the work
  // did not change since it, so its review was given again without a new
  // check (task 13, K3). The key is absent from a review written for this
  // submission and from every review stored before it.
  unchanged_from_attempt?: number
}

// --- R3: password-recovery self-service ---
// Mirror the shipped R2 backend schemas verbatim (verified against a fresh
// OpenAPI snapshot from backend main 0208b8e). Email validation is deliberately
// minimal on both ends (``@`` + non-empty domain, max 320) — the FE mirrors it,
// no strict RFC (RP6).

// Protected set/change of the recovery email (POST /portal/recovery-email).
export interface RecoveryEmailRequest {
  email: string
  // Needed for another address than the stored one (the first one too); left
  // out when the confirm link is asked for again.
  current_password?: string
}

// The recovery-email state after the request: another address is unconfirmed
// until its mailed link is used.
export interface RecoveryEmailResponse {
  recovery_email: string
  recovery_email_confirmed: boolean
}

// Public confirm landing (POST /portal/recovery-email/confirm) → 204.
export interface ConfirmRecoveryEmailRequest {
  token: string
}

// Public forgot-password request (POST /portal/password/forgot) → always 202
// (anti-enumeration). Identifies the credential by (tenant, login) — email is
// not unique.
export interface ForgotPasswordRequest {
  tenant_id: string
  login: string
}

// Public reset (POST /portal/password/reset) → 204. ``token`` from the email
// link's query string; ``password`` is the new secret (min 10, weak → 422).
export interface ResetPasswordRequest {
  token: string
  password: string
}


// --- Step Д: submission policy (DD-SP-V) ---
// What the submission door accepts, served by GET /portal/submission-policy so
// the form stops carrying copies of it. Three facts, one per gate the server
// runs, in the order a submission meets them.
//
// ``PortalAssignmentType`` is declared here rather than imported from the
// author bundle's ``AssignmentType``: the two applications share no types by
// ratified design (see the header of this file), and ``PortalSourceType``
// already sets the precedent for a portal-local twin of an author union.
export type PortalAssignmentType = 'test' | 'short_task' | 'task' | 'project'

export interface SubmissionPolicyEntry {
  // Upload cap in bytes, exactly as the server compares it.
  max_bytes: number
  // Allowed extensions, dot-prefixed and sorted — the form of the HTML
  // ``accept`` attribute, which is why nothing reshapes them here.
  accept: string[]
  // Whether the whole project must arrive as one archive; a loose file is
  // refused server-side with ``ARCHIVE_ONLY``.
  archive_only: boolean
  // The largest one file of an archive may be, unpacked. Optional: an older
  // backend does not send it.
  max_member_bytes?: number
}

export interface SubmissionPolicyResponse {
  // One entry per assignment kind — all four, not the two the server branches
  // on, so the form looks its own ``task_type`` up instead of re-deriving
  // "project or not" on this side of the boundary.
  policies: Record<PortalAssignmentType, SubmissionPolicyEntry>
}


// --- Units of the student's account (BIL-A, BIL-PAY, BIL-E) ---
// The student's billing routes (backend ``api/routes/portal_billing.py`` and
// ``billing_outlook.py``; schemas ``Billing*`` in ``api/schemas.py``, the very
// ones the author's routes answer with), synced by hand against backend main.
// Every amount is in units; the only money is a package's price. A refusal
// carries ``{ detail: { code, details } }`` — the page picks its words by
// ``code`` (``doorRefusal``) and never shows ``details``. Portal-local twins of
// the author's ``Billing*`` (ratify Q2); the shared billing components of
// ``src/components/billing`` take either, the shapes being the same.

export interface PortalBillingTerms {
  // Revision in force: the date it took effect, YYYY-MM-DD.
  terms_version: string
  consent_required: boolean
  consented_at: string | null
}

export interface PortalBillingConsentRequest {
  // The revision the student was shown; must be the one in force (409 else).
  terms_version: string
  // SHA-256 (lowercase hex) of the terms text shown.
  text_sha256: string
}

export interface PortalBillingConsent {
  terms_version: string
  consented_at: string
}

export interface PortalBillingPackage {
  id: string
  units: number
  // How long the package's units are valid from the day of purchase, in months.
  validity_months: number
  // Price per currency (ISO 4217) in minor units; EUR always.
  prices_minor: Record<string, number>
}

export interface PortalBillingPackages {
  packages: PortalBillingPackage[]
  purchase: {
    open: boolean
    reason: 'payment_unavailable' | 'purchase_not_open' | null
  }
}

export interface PortalBillingCheckoutRequest {
  package_id: string
}

export interface PortalBillingCheckout {
  provider: string
  checkout_id: string
  checkout_url: string
  // The platform's own number of the checkout (a UUID): the last segment of
  // the address the provider brings the student back to.
  checkout_ref: string
}

export interface PortalBillingCheckoutState {
  state: 'pending' | 'credited' | 'failed'
  package_id: string
  // Credited: the units the purchase brought; null otherwise.
  units: number | null
  // Credited: the units available now; null otherwise.
  balance_after: number | null
}

export interface PortalBillingBalance {
  balance: number
  reserved: number
  held: number
  // balance − reserved − held.
  available: number
  // Always 0 for a student.
  difference: number
  next_expiry: { units: number; expires_on: string } | null
}

// ``StatementLineKind`` of the backend: the key the screen translates.
export type PortalBillingStatementKind =
  | 'purchase'
  | 'admin_credit'
  | 'charge'
  | 'benefit_covered'
  | 'platform_covered'
  | 'expired'
  | 'refund'
  | 'refund_hold'
  | 'refund_released'
  | 'dispute_hold'
  | 'dispute_released'
  | 'dispute_lost'
  | 'difference_arisen'
  | 'difference_repaid'
  | 'difference_annulled'

export interface PortalBillingStatementItem {
  at: string
  kind: PortalBillingStatementKind
  affects_balance: boolean
  // affects_balance: signed by the change (+ in, − out). Otherwise a positive
  // amount held, freed or covered; the balance stays as it was.
  units: number
  balance_after: number
  // review | processing | task_preparation (a plain string on the wire).
  action: { kind: string; id: string } | null
}

export interface PortalBillingStatement {
  items: PortalBillingStatementItem[]
  next_cursor: string | null
}

// GET /portal/billing/outlook (without ``course_id``: the payment rule for the
// student only): who pays, and the reminders of "Мої курси" and "Юніти".
export interface PortalBillingOutlook {
  // About how many reviews the available units cover; null when the author
  // pays or nothing is known to price a review.
  reviews_left: number | null
  warning: 'low' | 'next_may_fail' | null
  expiring_soon: { units: number; expires_on: string } | null
  paid_by: 'self' | 'author'
  // The switch ``BILLING_CHARGING_ENABLED``: while it is off nothing is
  // charged, and the student is told nothing about units running short.
  charging_enabled: boolean
}

// GET /api/v1/public/numbers: public package list and typical review costs
// (no student session). Numbers are already rounded server-side.
export interface PortalPublicNumbersPackage {
  id: string
  units: number
  price_minor: number
  currency: string
  validity_months: number
  tax_mode: string
}

export interface PortalPublicNumbersReviewCost {
  status: string
  actual: {
    min: number | null
    typical: number | null
    max: number | null
  } | null
  smallest_package_reviews: {
    low: number | null
    typical: number | null
    high: number | null
  } | null
}

export interface PortalPublicNumbers {
  contract_version: number
  packages: PortalPublicNumbersPackage[]
  review_cost: {
    homework: PortalPublicNumbersReviewCost
    project?: PortalPublicNumbersReviewCost
  }
}

// POST /portal/tasks/{authored_document_id}/estimate (BIL-E, part B): what a
// review of this task costs before it is sent — without a file, the task's
// typical price; with the file about to be sent, the price of that file (the
// file is read by the doors, never stored; no submission is made). A file the
// doors refuse is 422 with the doors' code, as the submission would be.
//
// ``basis: "ceiling"``: the price could not be estimated, ``price_units`` is
// the most the review can cost, and ``enough`` / ``missing_units`` are counted
// from the task's typical price (or "available > 0" when even that is
// unknown) — so the threshold is ``available_units + missing_units`` when not
// enough. ``paid_by: "author"``: no numbers at all, ``enough`` true.
export interface PortalReviewEstimate {
  price_units: number | null
  available_units: number | null
  enough: boolean
  missing_units: number | null
  // Charging on AND the task's path not in its test mode.
  charging_enabled: boolean
  basis: 'typical' | 'file' | 'ceiling'
  paid_by: 'self' | 'author'
}

// The numbers of a 402 ``insufficient_units`` refusal of a submission:
// ``{"detail": {"code": "insufficient_units", "details": {…}}}`` — counted by
// the same function as the estimate.
export interface PortalUnitsShortfall {
  price_units: number
  available_units: number
  missing_units: number
}

// The numbers of a 409 ``price_changed`` refusal of a submission: the price has
// grown above the one shown to the student. A price that did not come is null, and
// is to be asked for again.
export interface PortalPriceChanged {
  price_units: number | null
  available_units: number | null
}

// --- Open courses (O-1): enrollment by a course link, login by email ---
// Backend ``api/routes/portal_join.py`` (schemas ``Join*``, ``PortalCourseJoin*``,
// ``PortalEmailLogin*`` in ``api/schemas.py``), synced by hand against the
// OpenAPI of the backend's open-courses branch. Every refusal is coded —
// ``{ detail: { code, details } }`` — and never echoes what was sent; a 429
// carries ``Retry-After`` (seconds). The portal picks its words by ``code``.

// GET /portal/join/{tenant_id}/{key}: the course the link leads to.
export interface JoinCourseCard {
  course_id: string
  course_title: string
  author_name: string
  // ISO 639-3: the course's own language first, then those of its materials.
  languages: string[]
  // The revision of the billing terms in force (YYYY-MM-DD): a join consents
  // to it and sends it back as ``terms_version``.
  terms_version: string
}

// What a join records besides the request itself: the "18 or older" mark
// (only ``true`` is accepted) and the consent to the billing terms — the
// revision in force and the fingerprint of the lines shown.
interface JoinMarks {
  adult: boolean
  terms_version: string
  text_sha256: string
}

// POST /portal/join/{tenant_id}/{key}/signup.
export interface JoinSignupRequest extends JoinMarks {
  login: string
  // At least the minimum length (422 otherwise).
  password: string
  email: string
  display_name?: string | null
  // The language of the pages and of the confirm email (ISO 639-1 or 639-3).
  interface_language?: string | null
  // Campaign source tag from `?src=<tag>` per billing contract (^[a-z0-9_-]{1,40}$).
  source_tag?: string
}

// 202 of signup and of resend: the request waits for the mailed link.
export interface JoinSignupResponse {
  signup_id: string
  // a***@d***.com
  email_masked: string
  // Confirm before this, or the request is void (7 days).
  expires_at: string
}

// POST /portal/join/resend: a new link; the previous one stops working.
export interface JoinResendRequest {
  signup_id: string
}

// POST /portal/join/confirm.
export interface JoinConfirmRequest {
  token: string
}

// 200 of confirm: a session, as the sign-in gives, and the course.
export interface JoinConfirmResponse extends PortalLoginResponse {
  tenant_id: string
  course_id: string
}

// POST /portal/join/{signup_id}/login (204): another login for a request whose
// own was taken before it was confirmed; the mailed token proves the request.
export interface JoinChangeLoginRequest {
  login: string
  token: string
}

// POST /portal/courses/join, with the session: a student with a login joins.
export interface PortalCourseJoinRequest extends JoinMarks {
  tenant_id: string
  key: string
  // Campaign source tag from `?src=<tag>` per billing contract (^[a-z0-9_-]{1,40}$).
  source_tag?: string
}

// 201 enrolled / 200 already_enrolled.
export interface PortalCourseJoinResponse {
  status: 'enrolled' | 'already_enrolled'
  course_id: string
}

// POST /portal/login-by-email (variant A): a confirmed email and the password;
// ``tenant_id`` and ``login`` only when sent again with a choice from ``choose``.
export interface PortalEmailLoginRequest {
  email: string
  password: string
  tenant_id?: string | null
  login?: string | null
}

// 200, one match: a session, as the sign-in gives, and its tenant.
export interface PortalEmailLoginResponse extends PortalLoginResponse {
  tenant_id: string
}

// A login the password matched: the portal asks which one.
export interface PortalEmailLoginChoice {
  tenant_id: string
  // The author's name.
  tenant_name: string
  login: string
}

// 200, several matches: no session.
export interface PortalEmailLoginChoiceResponse {
  choose: PortalEmailLoginChoice[]
}
