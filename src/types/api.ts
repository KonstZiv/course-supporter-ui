// ─── Enums ───

export type SourceType =
  | 'video'
  | 'presentation'
  | 'text'
  | 'web'
  | 'audio'
  | 'code'
  | 'test_object'
  // A file handed out with a task: nothing to read, nothing to reprocess.
  | 'data'
// The three states the server actually derives (backend ``MaterialState``:
// PENDING > READY > ERROR — orm.py). ``raw`` / ``integrity_broken`` were phantom
// UI-only values the wire never carries (deferred to Phase 2.x); narrowed
// 2026-08-06 (TASK-B §3 Б1) so the compiler forbids dead comparisons.
export type DocumentState = 'pending' | 'ready' | 'error'
export type MaterialRole = 'educational' | 'methodological'
export type AssignmentType = 'test' | 'short_task' | 'task' | 'project'
// What a material is for, in its author's word; students read it beside the
// step (backend ``MaterialPurpose``).
export type MaterialPurpose =
  | 'lecture_video'
  | 'short_test'
  | 'slides'
  | 'notes'
  | 'lesson_test'
  | 'homework'
  | 'extra_homework'
  | 'task_data'

// Informational queue-wait hint on a successful intake (DD-3.3c-I-B). The UI
// localizes the surrounding copy; this carries only the numbers.
export interface ProcessingEstimate {
  max_hours: number
  check_after_hours: number
}
// ``cancelled`` is a valid ``queued → cancelled`` transition in the backend
// Job state machine (Task 3.2.5a; the pre-3.2.4 UI type was missing it).
// ``obsolete`` is the L2 execution-seam terminal for "subject vanished" (the
// material/node was soft-deleted while the job was in flight) — a benign
// terminal, distinct from a human-driven ``cancelled``.
export type JobStatus =
  | 'queued'
  | 'active'
  | 'complete'
  | 'failed'
  | 'cancelled'
  | 'obsolete'

// ─── Course languages (Task 2.4.13) ───
// Whitelist + display metadata served by GET /api/v1/config/languages.
// Codes are canonical ISO 639-3. ``name_en`` comes from the SIL table and
// ``name_native`` from CLDR; the backend serves both for every language on
// its list. The type stays nullable because the contract allows null, and
// ``name_en`` is what is rendered then.

export interface LanguageEntry {
  code: string
  name_en: string
  name_native: string | null
}

export interface AllowedLanguagesResponse {
  items: LanguageEntry[]
  total: number
}

// ─── Node ───

export interface NodeResponse {
  id: string
  tenant_id: string
  parent_id: string | null
  title: string
  // ``default_language`` is null on child nodes but guaranteed non-null on
  // root nodes (parent_id === null) by the backend's
  // ``course_nodes_root_language_required`` CHECK constraint (Task 2.4.13).
  description: string | null
  default_language: string | null
  order: number
  content_hash: string | null
  children_count: number
  authored_documents_count: number
  created_at: string
  updated_at: string
}

// Root nodes require ``default_language`` (Task 2.4.13). Stored canonical
// ISO 639-3; the API accepts any standard form (639-1 / 639-3 / English
// name) and normalizes server-side.
export interface RootNodeCreateData {
  title: string
  description?: string | null
  default_language: string
}

// Children remain optional — language is dead-data on the child; runtime
// inheritance reads only the root. Field kept for forward-compat.
export interface ChildNodeCreateData {
  title: string
  description?: string | null
  default_language?: string | null
}

export interface NodeTreeResponse {
  id: string
  parent_id: string | null
  title: string
  description: string | null
  order: number
  content_hash: string | null
  children: NodeTreeResponse[]
}

export interface AuthoredDocumentSummary {
  id: string
  course_node_id: string
  source_type: SourceType
  material_role: MaterialRole
  task_type: AssignmentType | null
  order: number
  filename: string | null
  // The name the author gave (task 07b); null for a document without one.
  title: string | null
  // The automatic name and the description, from the active summary; null
  // without one. Optional: an older backend does not send them.
  summary_title?: string | null
  summary_description?: string | null
  source_url: string
  language: string | null
  state: DocumentState
  // The node-tree summary carries the derived phase (backend
  // AuthoredDocumentSummaryResponse), so lists/cards can show ``awaiting_author``
  // without fetching the full document. Unlike the detail response it does NOT
  // carry ``file_roles`` — the confirm screen fetches those separately.
  processing_phase: ProcessingPhase
  content_fingerprint: string | null
  error_message: string | null
  error_category: string | null
  created_at: string
  // A test written in the system, as the author's tree marks it (backend
  // ``AuthoredDocumentSummaryResponse.test_state``, task Б2): ``draft`` — never
  // published; ``published`` — the draft equals the latest version;
  // ``changed`` — published, and the draft differs from it. ``null`` for any
  // other document and for a test whose state could not be read. Optional: a
  // backend without the field reads as ``null``.
  test_state?: TestState | null
  // Optional: an older backend does not send it, and then it cannot be set.
  purpose?: MaterialPurpose | null
}

// A test's publication state on the author's tree (task Б2).
export type TestState = 'draft' | 'published' | 'changed'

// Methodist summary badge state surfaced per-node on the tree-feed
// (Task 3.2.5b commit-1): ``none`` (no summary), ``draft`` (generated, not
// yet approved), ``approved`` (author-approved).
export type SummaryStatus = 'none' | 'draft' | 'approved'

export interface NodeWithDocuments {
  id: string
  parent_id: string | null
  title: string
  description: string | null
  default_language: string | null
  order: number
  content_hash: string | null
  // Backend-computed badge state (Task 3.2.5b). Always present on the wire
  // (defaulted server-side); orthogonal to ``materials_changed``.
  summary_status: SummaryStatus
  // Axis-1 staleness ONLY: the node's materials changed after the summary
  // was generated (Raw.source_content_hash != CourseNode.content_hash). NOT
  // the generate-route's two-axis ``uncovered_stale`` — the label is
  // "materials changed", not "needs regeneration". Independent of
  // ``summary_status`` (an approved node can still be materials_changed).
  materials_changed: boolean
  authored_documents: AuthoredDocumentSummary[]
  children: NodeWithDocuments[]
}

export interface NodeListResponse {
  items: NodeResponse[]
  total: number
  limit: number
  offset: number
}

// ─── File roles (№21) ───

// External processing phase (L3 + №21): ``awaiting_author`` = prep produced a
// file-role proposal the author has not yet confirmed.
export type ProcessingPhase =
  | 'queued'
  | 'processing'
  | 'awaiting_author'
  | 'ready'
  | 'error'

export type FileRoleToken = 'full' | 'auxiliary' | 'structure_only'

export interface FileRoleProposalEntry {
  role: FileRoleToken
  reason: string
}

// The system's suggestion, written by the DOCUMENT_PREPARATION job.
export interface FileRoleProposal {
  files: Record<string, FileRoleProposalEntry>
  tree_digest: string
  computed_at: string
  // Files sanitization removed (safety + service dirs) — count only; the
  // author cannot restore them (decision 4). Absent on older proposals.
  removed?: { count: number }
}

// The author's confirmation, written by the confirm endpoint.
export interface FileRoleDecision {
  files: Record<string, FileRoleToken>
  tree_digest: string
  decided_at: string
}

export interface FileRoles {
  proposal?: FileRoleProposal
  decision?: FileRoleDecision
}

// POST /documents/{id}/file-roles body — full coverage of proposal.files.
export interface ConfirmFileRolesRequest {
  files: Record<string, FileRoleToken>
  tree_digest: string
}

// ─── Code-material structure (step Г2 §1.3) ───
// What a code material's processing left out. Served by
// ``GET /api/v1/documents/{id}/structure``; 404 when the document has no
// structure at all (a non-code material, or code still being processed) —
// which is a different answer from two empty lists, and the caller must not
// collapse them.

export interface DocumentStructureEntry {
  /** Path inside the archive. */
  path: string
  /** Size in bytes, as the archive declared it. */
  size: number
  /** Bare ``CodeStructureReason`` token — the dictionary key. */
  reason: string
  /**
   * What the token cannot say by itself: the matched directory, pattern or
   * filename. Usually the half the author actually recognises. Null when the
   * path already carries it.
   */
  detail: string | null
  /**
   * Raw files this row stands for — a denylist directory is collapsed to one
   * row. Null where the concept does not apply (one file).
   */
  entries: number | null
}

export interface DocumentStructureResponse {
  /** Files whose contents never reached the model. */
  excluded: DocumentStructureEntry[]
  /** Files named to the model as structure, contents not sent. */
  description_only: DocumentStructureEntry[]
}

// ─── Document ───

export interface AuthoredDocumentResponse {
  id: string
  course_node_id: string
  // Denormalised course root (A-BE-2). Backend column is NOT NULL, so this is
  // always present — never null. Equals course_node_id for a root-node document.
  course_root_id: string
  source_type: SourceType
  material_role: MaterialRole
  task_type: AssignmentType | null
  order: number
  filename: string | null
  // The name the author gave (task 07b); null for a document without one.
  title: string | null
  // The automatic name and the description, from the active summary; null
  // without one. Optional: an older backend does not send them.
  summary_title?: string | null
  summary_description?: string | null
  source_url: string
  language: string | null
  state: DocumentState
  processing_phase: ProcessingPhase
  file_roles: FileRoles | null
  // Id of the Job currently processing this material, or null (wire field
  // ``job_id``). Full openapi resync: replaces the mistyped ``pending_job_id``
  // and the raw/processed hash block (content_fingerprint, raw_hash,
  // raw_size_bytes, processed_hash, processed_at, pending_since) — none of which
  // the response schema carries.
  job_id: string | null
  error_message: string | null
  error_category: string | null
  created_at: string
  updated_at: string
}

// ─── Test written in the system (tasks 07b, 07c) ───
// A ``test_object`` document read and written through its own routes
// (``src/api/tests.ts``). The responses mirror the OpenAPI schemas of the same
// names. The request body and the coded refusals are not in the OpenAPI — the
// routes read the raw body and refuse through ``HTTPException`` — so their
// source is the backend code named at each.

export type DraftCheckState = 'not_checked' | 'in_progress' | 'ready' | 'failed'

export type IncompleteCode =
  | 'TEST_NO_QUESTIONS'
  | 'TEST_TEXT_EMPTY'
  | 'TEST_OPTIONS_COUNT'
  | 'TEST_NO_CORRECT_OPTION'

export interface WrittenTestOption {
  // The letter a publication would give it now, in the course's alphabet.
  label: string
  text: string
  correct: boolean
}

export interface WrittenTestQuestion {
  // Its place from 1, as a string: the key of the check's explanations and
  // doubts.
  number: string
  text: string
  options: WrittenTestOption[]
  // The author's own explanation.
  explanation: string | null
}

export interface WrittenTestDraft {
  pass_threshold: number | null
  questions: WrittenTestQuestion[]
}

export interface WrittenTestVersion {
  number: number
  // The visible digest — the ``version`` a student is shown.
  version: string
  published_at: string
}

// A place the draft is not finished at, counted from 1: ``question`` is null
// for a test with no questions, ``option`` is set only for an option's own
// empty text.
export interface WrittenTestIncompletePlace {
  code: IncompleteCode
  question: number | null
  option: number | null
}

// What the check of the draft as it stands found. The explanations and doubts
// are the model's, by question number, and empty until ``ready``; ``doubts``
// names only the doubted questions.
export interface WrittenTestCheck {
  state: DraftCheckState
  explanations: Record<string, string>
  doubts: Record<string, boolean>
}

export interface WrittenTestResponse {
  id: string
  course_node_id: string
  title: string | null
  // The course language (ISO 639-3) the letters are in.
  language: string
  draft: WrittenTestDraft
  // The version in force; null before the first publication.
  published: WrittenTestVersion | null
  course_root_id: string
  // Whether a publication now would give a new version; true before the first
  // one. A new title is no change.
  unpublished_changes: boolean
  // Every unfinished place, in reading order — the same entries a refused
  // check or publication lists.
  incomplete: WrittenTestIncompletePlace[]
  check: WrittenTestCheck
}

export interface WrittenTestPublicationResponse {
  // True for a new version (201); false when the draft equals the version in
  // force (200).
  created: boolean
  published: WrittenTestVersion
}

// The explanations of a test's questions, in the languages students read
// reviews in (GET /api/v1/tests/{document_id}/explanations).
export type TestExplanationStatus = 'none' | 'in_progress' | 'ready' | 'failed'

export interface TestExplanationLanguage {
  language: string
  course_language: boolean
  status: TestExplanationStatus
  failure_code: string | null
  // What ordering costs, and the most it takes; null when there is nothing to
  // order or the price cannot be calculated now.
  price_units: number | null
}

export interface TestExplanationsView {
  // The published version the answer is about; null for a test not published.
  version: number | null
  explained_by_author: boolean
  languages: TestExplanationLanguage[]
  charging_enabled: boolean
  available_units: number | null
}

// The draft a test route takes as JSON — the fields of backend
// ``homework/test_yaml.py`` (``_TEST_FIELDS``, ``_QUESTION_FIELDS``,
// ``_OPTION_FIELDS``). Creating a test needs its title; a title given on a
// replacement renames the test.
export interface WrittenTestBody {
  title?: string
  // Left out when unset: the route refuses ``null`` (TEST_FIELD_INVALID).
  pass_threshold?: number
  questions: WrittenTestBodyQuestion[]
}

export interface WrittenTestBodyQuestion {
  text: string
  options: WrittenTestBodyOption[]
  // The route reads an empty explanation as none.
  explanation?: string
}

export interface WrittenTestBodyOption {
  text: string
  correct: boolean
}

// Where a refusal of the format points (backend ``RefusalPlace``): counted
// from 1, null when unknown. ``line`` and ``column`` are in a YAML file;
// ``question`` and ``option`` are positions in the draft sent.
export interface TestRefusalPlace {
  line: number | null
  column: number | null
  question: number | null
  option: number | null
}

// A coded refusal of a test route, out of FastAPI's ``detail`` envelope
// (backend ``api/routes/_author_shared.py``, ``test_objects.py``). ``place``
// comes with a refusal of the format (422 or 413, ``TEST_*``), ``incomplete``
// with ``TEST_DRAFT_INCOMPLETE``, ``category`` with ``SECURITY_REJECTED``;
// each is null for a refusal without it. ``details`` is English for the
// developer — never shown to the author.
export interface TestRefusal {
  code: string
  details: string
  place: TestRefusalPlace | null
  incomplete: WrittenTestIncompletePlace[] | null
  category: string | null
}

// ─── Project base (KD18 P6) ───
// The author-facing base archive attached to a ``task_type='project'`` document.
// Its normalization is the base's OWN lifecycle (pending → ready | failed),
// distinct from DocumentState — a dedicated union, not a reuse.

export type ProjectBaseState = 'pending' | 'ready' | 'failed'

// GET /documents/{id}/base — the LATEST version, ANY state (author monitoring
// of a fresh upload; get_latest, not latest-ready). ``failure_reason`` is
// non-null only for ``failed``; ``snapshot_hash`` is null until ``ready``.
export interface ProjectBaseStateResponse {
  version: number
  state: ProjectBaseState
  failure_reason: string | null
  snapshot_hash: string | null
}

// POST /documents/{id}/base — 202, normalization runs async (NO job_id;
// the FE polls GET /documents/{id}/base for pending → ready | failed).
export interface ProjectBaseAttachResponse {
  base_version_id: string
  version: number
  state: ProjectBaseState
}

// GET /documents/{id}/base/manifest — the typed P1 Manifest (DD-6-V). Fetched
// ONLY when state='ready' (the route is READY-only, 404 otherwise).
export type EntryClass = 'text' | 'document' | 'binary'
export type ExcludedReason =
  | 'denylist_dir'
  | 'magic_mismatch'
  | 'nested_archive'
  | 'may_contain_secrets'

export interface ManifestEntry {
  path: string
  size: number
  hash: string
  cls: EntryClass
}

export interface ExcludedEntry {
  path: string
  reason: ExcludedReason
  entries: number
  size: number
}

export interface ProjectBaseManifest {
  schema: number
  aggregate_hash: string
  included: ManifestEntry[]
  excluded: ExcludedEntry[]
  total_files: number
  total_bytes: number
}

// ─── Job ───
//
// ``JobResponse`` is the full GET /jobs/{job_id} wrapper. The fields beyond
// the pre-3.2.4 set (tenant_id, course_node_id, arq_job_id, current_stage,
// stage_progress, result_data) landed across Phase 3.2.x. ``stage_progress``
// is generic JSONB on the wire (additionalProperties: true) — its shape
// depends on job_type. This UI's only ``JobResponse`` consumer is
// node_summary_regeneration polling (document-state polling uses a separate
// axis — ``nodesApi.getDetail``), so ``stage_progress`` is typed as the
// summary run-state shape below.

export interface JobResponse {
  id: string
  job_type: string
  priority: string
  status: JobStatus
  tenant_id: string | null
  course_node_id: string | null
  arq_job_id: string | null
  // The active pass — 'bottomup' / 'topdown' / null when the run is not
  // executing. Completion is signalled by ``status='complete'``, never by a
  // ``current_stage`` sentinel (backend invariant).
  current_stage: string | null
  stage_progress: NodeSummaryRunState | null
  result_data: Record<string, unknown> | null
  error_message: string | null
  error_category: string | null
  queued_at: string
  started_at: string | null
  completed_at: string | null
}

// ─── Author work-list (step A) ───
//
// Two read-only doors over one query layer: GET /api/v1/jobs (flat list) and
// GET /api/v1/jobs/history (grouped by material). Author scope only. The flat
// door feeds the activity strip (step В, useActivityStrip); the history door is
// not yet consumed (step Г). Types stay synced to the server per the
// contract-drift discipline (vision-rules#18).

// The work-state axis of a Job ROW (step A §3): derived purely from the backend
// Job.status. Distinct from ProcessingPhase (a MATERIAL axis) — a job row never
// carries ``awaiting_author``. Live tokens ('queued' / 'processing') match the
// material phase words verbatim; terminals are outcome words.
export type JobState =
  | 'queued'
  | 'processing'
  | 'ready'
  | 'error'
  | 'cancelled'
  | 'obsolete'

// The four job kinds the doors ever return (homework_processing / s3_cleanup are
// never author-facing and cannot appear).
export type AuthorJobType =
  | 'document_processing'
  | 'document_preparation'
  | 'node_summary_regeneration'
  | 'base_normalize'

// Door-1 ``state_class`` query filter (backend ``Literal["in_flight","at_rest"]``):
// narrows the flat list to live work or to finished work. Omitted → both.
export type StateClass = 'in_flight' | 'at_rest'

// One row of door 1; also the ``last_job`` of a history row (door 2).
export interface JobListItemResponse {
  id: string
  job_type: AuthorJobType
  job_state: JobState
  queued_at: string
  // Worker-pickup time; null for work terminated straight from the queue.
  started_at: string | null
  completed_at: string | null
  subject_type: string | null
  subject_id: string | null
  // Resolved material anchor; null for node-summary work.
  material_id: string | null
  // Material label as stored — a scrubbed marker for a deleted source; the
  // server neither invents nor hides it.
  display_name: string | null
  display_deleted: boolean
  display_deleted_at: string | null
  // Source type (document work only), for the deleted marker.
  material_source_type: SourceType | null
  // Base-archive version (base-normalize work only).
  base_version: number | null
  current_stage: string | null
  // Progress checkpoint as stored — polymorphic by job_type (frame-progress for
  // video ingestion, run-state for node summary); a later step narrows the shape.
  stage_progress: Record<string, unknown> | null
}

export interface JobListResponse {
  items: JobListItemResponse[]
  total: number
  limit: number
  offset: number
}

// One row of door 2 — a material with its work history (grouped server-side).
export interface MaterialHistoryItemResponse {
  material_id: string
  display_name: string | null
  material_deleted: boolean
  material_deleted_at: string | null
  material_source_type: SourceType | null
  // The material's real processing phase; null when the material is deleted
  // (a deleted material is a marker, not a phase).
  processing_phase: ProcessingPhase | null
  last_job: JobListItemResponse
  jobs_count: number
}

export interface MaterialHistoryResponse {
  items: MaterialHistoryItemResponse[]
  total: number
  limit: number
  offset: number
}

// ─── NodeSummary run-state (Job.stage_progress for node_summary_regeneration) ───
//
// Mirrors backend ``storage/node_summary_run_state.py`` (Pydantic). That
// module is the source of truth: the OpenAPI snapshot types stage_progress as
// opaque ``object`` and cannot drive these shapes (probe 2026-06-13).

// Per-node lifecycle status inside a run (backend NodeSummaryNodeStatus).
// Five values: 'not_applicable' = pass is exempt by construction (Pass 2 on
// the course root); 'skipped_memo' = hash key matched, LLM hook not invoked.
export type NodeSummaryNodeStatus =
  | 'pending'
  | 'done'
  | 'skipped_memo'
  | 'not_applicable'
  | 'error'

// Severity drives UI rendering EXCLUSIVELY (DD-3.2.2-B): 'ERROR' = anomaly
// (alert style); 'WARNING' = expected-by-design (e.g. force-bypass of
// uncovered_stale) — rendered muted, never an alert.
export type RunErrorSeverity = 'WARNING' | 'ERROR'

// Machine-readable category. UI does NOT interpret this — only ``severity``
// controls style; listed for reference / future diagnostics. ``null`` on
// catch sites without a parent-Raw discriminator.
export type RunErrorClass =
  | 'parent_intentionally_out_of_run_scope'
  | 'parent_summary_missing_within_scope'
  | 'parent_node_missing_from_database'

// A single per-node error (the append-only ``errors[]``). Liberal by design:
// the backend model carries ``extra='allow'`` so forward-schema additions on
// future tasks must not break reads — the index signature mirrors that. UI
// shows ``reason`` verbatim (human text, never parsed for logic).
export interface NodeSummaryRunError {
  node_id: string
  stage: 'bottomup' | 'topdown'
  reason: string
  at: string
  severity: RunErrorSeverity
  error_class: RunErrorClass | null
  [key: string]: unknown
}

export interface NodeSummaryRunScope {
  in_scope_node_ids: string[]
  uncovered_stale_node_ids: string[]
}

// Top-level shape persisted under ``Job.stage_progress``. ``errors`` is the
// top-level append-only list — NOT nested under pass1/pass2 (those are
// per-node status maps keyed by CourseNode id).
export interface NodeSummaryRunState {
  vertex_node_id: string
  force: boolean
  scope: NodeSummaryRunScope
  pass1: Record<string, NodeSummaryNodeStatus>
  pass2: Record<string, NodeSummaryNodeStatus>
  errors: NodeSummaryRunError[]
  started_at: string
  updated_at: string
}

// ─── POST /api/v1/nodes/{node_id}/summary/generate ───
//
// Request body; ``force`` widens only the API's 422 decision on
// uncovered_stale (memo-skip is unconditional in the orchestrator). Response
// is 202 with a full ``JobResponse`` — render starts from it, then polls
// GET /jobs/{job_id}.
export interface NodeSummaryGenerateRequest {
  force?: boolean
}

// 422 body on /generate (force=false + stale CourseNodes outside the vertex
// subtree). Discriminated union on ``reason`` — narrow by EXACT value, never
// by field presence: ``not_yet_generated`` shares the shape family on sibling
// summary routes (P6 GET, consumed in 3.2.5b). Read via ``ApiError.body``.
export interface UncoveredStaleNodesDetail {
  reason: 'uncovered_stale_nodes'
  uncovered_stale_node_ids: string[]
  hint: string
}

export interface NotYetGeneratedDetail {
  reason: 'not_yet_generated'
}

export type SummaryErrorDetail =
  | UncoveredStaleNodesDetail
  | NotYetGeneratedDetail

// ─── NodeSummaryFinal review/edit contract (P6 GET / edit-view / PATCH) ───
//
// Task 3.2.5b. Success-contract shapes mirror the backend OpenAPI snapshot
// from main (c05b11b). Error-envelope forms are NOT taken from the snapshot
// (app.openapi() serializes them opaquely — generic object / HTTPValidationError);
// they are the runtime forms confirmed by live curl this session (consumed in
// c3/c4, never read via ``body.reason`` directly — KD-D 3.2.5a):
//   * PATCH 422 has TWO forms: pydantic extra-forbid array
//     ``{detail: [{loc, msg, type}]}`` (non-editable key) AND manual string
//     ``{detail: "No editable fields supplied in PATCH body."}`` (empty body).
//   * P6 GET 404 differs by ``detail`` form: generic string
//     ``{detail: "Node not found"}`` vs object ``{detail: {reason: "not_yet_generated"}}``.

// Object-array item for ``knowledge`` / ``skills``. The snapshot types these
// loosely as ``Record<string, string>`` (open additionalProperties), but the
// ratified surface + the c4 pair-editor (which owns the write shape the UI
// produces) fix them as {name, description}; tightened deliberately. Distinct
// from ``previous_snapshot`` below, which the UI only reads and so stays loose.
export interface LearningOutcomeItem {
  name: string
  description: string
}

// GET /api/v1/nodes/{node_id}/summary (P6, 200 branch); also edit-view.final
// and the 200 body of PATCH / approve / accept-raw.
export interface NodeSummaryFinal {
  id: string
  course_node_id: string
  // Editable family (10) — KD11 §1043-1054.
  title: string | null
  description: string | null
  learning_objectives: string[]
  knowledge: LearningOutcomeItem[]
  skills: LearningOutcomeItem[]
  success_criteria: string[]
  assessment_approach: string | null
  teaching_approach: string | null
  key_activities: string[]
  common_mistakes: string[]
  // Read-only — copied from Raw (KD11). Rendered verbatim, never edited,
  // never transformed (concept = bilingual search key, §4).
  main_concepts: string[]
  secondary_concepts: string[]
  enclosing_context: string | null
  // Forward-compat empty-leaf author flow (no UI flow sets these in 3.2.5b).
  is_manual: boolean
  manual_description: string | null
  // Size metrics (read-only).
  own_documents_count: number
  own_chars_count: number
  cumulative_documents_count: number
  cumulative_chars_count: number
  // Hash + approval pair. approved_at and enclosing_context_updated_at are
  // TWO independent timestamps — never assume the whole Final was approved
  // at one moment (KD11 §1069).
  content_hash: string | null
  approved_at: string | null
  enclosing_context_updated_at: string | null
  created_at: string
  updated_at: string
}

// GET /api/v1/node-summaries/{node_id}/edit-view (200).
export interface NodeSummaryEditView {
  final: NodeSummaryFinal
  // API alias for NodeSummaryRaw.methodist_observations — shown before approve.
  raw_observations: string[]
  // Snapshot of the prior Final captured at the last automatic overwrite;
  // ``null`` when no overwrite has occurred yet. Backend emits it as an
  // untyped dict (a possibly-older schema's Final), so it is INTENTIONALLY a
  // loose map — never typed as NodeSummaryFinal (false confidence). The diff
  // (c5) reads it defensively.
  previous_snapshot: Record<string, unknown> | null
}

// PATCH /api/v1/node-summaries/{node_id}/final — editable family only
// (server ``extra='forbid'``). All keys optional; Save sends ONLY changed
// keys (partial PATCH). The UI never sends non-editable keys (concepts /
// enclosing_context / hash / timestamps / is_manual).
export interface NodeSummaryFinalUpdate {
  title?: string | null
  description?: string | null
  learning_objectives?: string[] | null
  knowledge?: LearningOutcomeItem[] | null
  skills?: LearningOutcomeItem[] | null
  success_criteria?: string[] | null
  assessment_approach?: string | null
  teaching_approach?: string | null
  key_activities?: string[] | null
  common_mistakes?: string[] | null
}

// ─── Cost (vision §3 KD5; contract after BIL-C, #600) ───
//
// Tenant-wide cost summary. Backend always echoes resolved `from`/`to`
// (Tenant.created_at fallback for `from`, today UTC for `to`) so both
// fields are required on the wire. KD5 invariant:
//   total_usd == sum(by_course.cost_usd) + unattributed_cost_usd
// and the same for each field of the `*_by_kind` splits, where
// `unattributed_cost_usd` aggregates ESCs whose Job has no
// course_node_id (orphan jobs).
//
// Every money figure of a cost report travels with its `CostByKind`
// split (`total_by_kind` / `unattributed_by_kind` on a response,
// `by_kind` on a row), and the figure itself is `exact_usd +
// estimated_usd` of that split. No screen reads the split; it is typed
// because the contract carries it, so a field never arrives unnoticed.
//
// Drill-down (`CourseCostResponse`, `ByNodeEntry`, `ByActionEntry`) is
// out of scope for 0.UI — Phase 1+ task adds the per-course view and
// the corresponding types here. Keep this block minimal until then.

export interface CostByKind {
  /**
   * Sums from every usage detail the provider reported, at the prices in
   * force at the call.
   */
  exact_usd: number
  /**
   * Sums under a named approximation — e.g. a failed call's input counted
   * by us, cached tokens without a cached price.
   */
  estimated_usd: number
  /** Paid calls with no defensible sum: counted, never summed as zero. */
  unknown_calls: number
}

export interface ByCourseEntry {
  course_node_id: string
  course_title: string
  cost_usd: number
  by_kind: CostByKind
}

export interface ByProviderEntry {
  provider: string
  model_id: string
  cost_usd: number
  by_kind: CostByKind
}

export interface CostSummaryResponse {
  from: string
  to: string
  total_usd: number
  total_by_kind: CostByKind
  unattributed_cost_usd: number
  unattributed_by_kind: CostByKind
  by_course: ByCourseEntry[]
  by_provider: ByProviderEntry[]
}

// ─── Homework cost-attribution (Phase 6, 6.HC — DD-6-I Variant A) ───
//
// A cross-section separate from /cost/summary. Homework Jobs carry
// course_node_id=NULL, so their cost lands in summary's
// `unattributed_cost_usd` bucket and is attributed here instead. Drilled
// on demand as a 3-level tree, each level a request keyed by the parent:
//   L1 /cost/homework → L2 .../course/{id} → L3 .../task/{id}.
// The task total (L4) is a row in the L2 response — there is no standalone
// task-aggregate endpoint.
//
// A NEW type set, NOT an extension of `CostSummaryResponse`: the L1 shape
// has no `unattributed_cost_usd` / `by_provider`, and the breakdowns add
// `is_deleted` (soft-deleted task, shown not hidden) / `task_label`
// (backend-composed) / `student_display` (backend-composed fallback —
// display_name → login → external_id → id; the FE renders it verbatim).
// Money figures carry the same `CostByKind` split as the summary.
// Shapes verified field by field against the live `/openapi.json` after
// BIL-C (#600).

export interface HomeworkByCourseEntry {
  course_node_id: string
  course_title: string
  cost_usd: number
  by_kind: CostByKind
}

export interface HomeworkByTaskEntry {
  authored_document_id: string
  task_label: string
  is_deleted: boolean
  cost_usd: number
  by_kind: CostByKind
}

export interface HomeworkByStudentEntry {
  student_id: string
  student_display: string
  cost_usd: number
  by_kind: CostByKind
}

export interface HomeworkCostResponse {
  from: string
  to: string
  total_usd: number
  total_by_kind: CostByKind
  by_course: HomeworkByCourseEntry[]
}

export interface HomeworkCourseCostResponse {
  course_node_id: string
  from: string
  to: string
  by_task: HomeworkByTaskEntry[]
}

export interface HomeworkTaskCostResponse {
  authored_document_id: string
  from: string
  to: string
  by_student: HomeworkByStudentEntry[]
}

// --- Phase 6 T5: tenant-admin student management (author app) ---
// Mirrors the backend 7-route contract (5 write T1 + 2 read T5-BE). Diffed
// against the OpenAPI snapshot from backend main. Course roots for the bind
// picker reuse the existing NodeResponse / NodeListResponse (nodesApi).

// O-1: who made an enrollment — the author, or the student by the course link.
// On a roster row it is the source of the student's first enrollment.
export type EnrollmentSource = 'author' | 'self'

export interface StudentRosterItem {
  student_id: string
  external_id: string
  // login / is_active are null for integration-mode students that never got
  // a portal credential (LEFT join). is_active mirrors the revoke state
  // (DD-6-A): null = no credential, true = active, false = access revoked.
  login: string | null
  display_name: string | null
  is_active: boolean | null
  enrollment_count: number
  source: EnrollmentSource
}

export interface StudentRosterResponse {
  // DD-6-M: the tenant these students belong to, so the author UI can build the
  // shared portal link `${VITE_PORTAL_ORIGIN}/${tenant_id}/login` without
  // exposing the UUID elsewhere. Present even at 0 courses.
  tenant_id: string
  items: StudentRosterItem[]
  total: number
  limit: number
  offset: number
}

export interface StudentEnrollmentItem {
  course_node_id: string
  enrolled_at: string
  source: EnrollmentSource
}

export interface StudentEnrollmentsResponse {
  student_id: string
  items: StudentEnrollmentItem[]
}

export type ProvisionMode = 'generate' | 'manual' | 'existing'

export interface ProvisionStudentRequest {
  mode: ProvisionMode
  // Cross-field (validated client-side before POST, mirrors the backend
  // model_validator): manual → external_id required; existing → student_id
  // required; generate → external_id omitted.
  external_id?: string | null
  student_id?: string | null
  login: string
  password: string
  display_name?: string | null
}

export interface ProvisionStudentResponse {
  student_id: string
  external_id: string
  login: string
}

// DD-6-J author-side password reset (fallback path). Schema floor only — the
// real minimum-length policy is enforced backend-side at hash time (a weak
// password maps to 422), exactly as provisioning does.
export interface SetStudentPasswordRequest {
  password: string
}

export interface EnrollmentRequest {
  student_id: string
  course_node_id: string
}

// POST /students/enrollments (201): always 'author' — a grant by the author.
export interface EnrollmentBound {
  student_id: string
  course_node_id: string
  source: EnrollmentSource
}

// O-3: the course's open enrolment link (GET and POST open|rotate|close of
// /nodes/{course_id}/enrollment-link). While closed, key and url are null.
export interface EnrollmentLink {
  open: boolean
  key: string | null
  url: string | null
}

// ─── Units of the author's account (BIL-A, BIL-PAY) ───
//
// The author's billing routes (`api/routes/billing.py`, schemas
// `Billing*` in `api/schemas.py`), synced by hand against backend main.
// Every amount is in units; the only money is a package's price.
// A refusal carries `{ detail: { code, details } }` — the screen picks its
// words by `code` (`billingReason`), never shows `details`.

export interface BillingTermsResponse {
  /** Revision in force: the date it took effect, YYYY-MM-DD. */
  terms_version: string
  consent_required: boolean
  consented_at: string | null
}

export interface BillingConsentRequest {
  /** The revision the author was shown; must be the one in force. */
  terms_version: string
  /** SHA-256 (lowercase hex) of the terms text shown. */
  text_sha256: string
}

export interface BillingConsentResponse {
  terms_version: string
  consented_at: string
}

export interface BillingPackage {
  id: string
  units: number
  /** How long the package's units are valid from the day of purchase, in months. */
  validity_months: number
  /** Price per currency (ISO 4217) in minor units; EUR always. */
  prices_minor: Record<string, number>
}

export type BillingPurchaseClosedReason =
  | 'payment_unavailable'
  | 'purchase_not_open'

export interface BillingPurchaseState {
  open: boolean
  reason: BillingPurchaseClosedReason | null
}

export interface BillingPackagesResponse {
  packages: BillingPackage[]
  purchase: BillingPurchaseState
}

export interface BillingCheckoutRequest {
  package_id: string
}

export interface BillingCheckoutResponse {
  provider: string
  checkout_id: string
  checkout_url: string
  /** The platform's own number of the checkout (a UUID). */
  checkout_ref: string
}

export type BillingCheckoutState = 'pending' | 'credited' | 'failed'

export interface BillingCheckoutStateResponse {
  state: BillingCheckoutState
  package_id: string
  /** Credited: the units the purchase brought; null otherwise. */
  units: number | null
  /** Credited: the units available now; null otherwise. */
  balance_after: number | null
}

export interface BillingNextExpiry {
  units: number
  /** The day they burn (UTC), YYYY-MM-DD. */
  expires_on: string
}

export interface BillingBalanceResponse {
  balance: number
  reserved: number
  held: number
  /** balance − reserved − held. */
  available: number
  difference: number
  next_expiry: BillingNextExpiry | null
}

/** `StatementLineKind` of the backend: the key the screen translates. */
export type BillingStatementKind =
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

export interface BillingStatementAction {
  /** review | processing | task_preparation (a plain string on the wire). */
  kind: string
  id: string
}

export interface BillingStatementItem {
  at: string
  kind: BillingStatementKind
  affects_balance: boolean
  /**
   * affects_balance: signed by the change (+ in, − out). Otherwise a
   * positive amount held, freed or covered; the balance stays as it was.
   */
  units: number
  balance_after: number
  action: BillingStatementAction | null
}

export interface BillingStatementResponse {
  items: BillingStatementItem[]
  next_cursor: string | null
}

// ─── Reminders, prices before an action, spending (BIL-E) ───
//
// `api/routes/billing_outlook.py` (`AuthorOutlookResponse`),
// `api/routes/billing_estimates.py` (`ProcessingEstimateRequest`,
// `AuthorEstimateResponse`) and `api/routes/billing.py` with the
// `BillingSpending*` schemas of `api/schemas.py`. Units only.

export interface BillingExpiringSoon {
  units: number
  /** The day they burn (UTC), YYYY-MM-DD. */
  expires_on: string
}

/** Students' reviews the author pays for under a rule, waiting for units. */
export interface BillingHeldReviews {
  /** How many; 0 when none waits (always 0 for an author with credit). */
  count: number
  oldest_at: string | null
  /** The waiting reviews' prices together, less the available units; ≥ 0. */
  missing_units: number
}

/** GET /billing/outlook. */
export interface BillingOutlookResponse {
  /** About how many days the units last at the last week's pace. */
  days_left: number | null
  warning: 'runs_out_soon' | null
  expiring_soon: BillingExpiringSoon | null
  held_reviews: BillingHeldReviews
}

/** `kind` of POST /nodes/{node_id}/documents/estimate. */
export type MaterialEstimateKind =
  | 'text'
  | 'web'
  | 'code'
  | 'audio'
  | 'video'
  | 'presentation'

/** What the client knows of a material before it is processed. */
export interface ProcessingEstimateRequest {
  kind: MaterialEstimateKind
  duration_sec?: number | null
  slides?: number | null
  text_chars?: number | null
  files?: number | null
}

/**
 * The price of an author's action and whether it may start now
 * (POST /nodes/{node_id}/documents/estimate,
 * POST /documents/{document_id}/reference/estimate).
 */
export interface AuthorEstimateResponse {
  /** null — no price; `unpriced_reason` says why. 0 with no reason is free. */
  price_units: number | null
  available_units: number | null
  /** available ≥ price, or credit allowed, or charging off; true without a price. */
  enough: boolean
  /** null without a price. */
  missing_units: number | null
  charging_enabled: boolean
  unpriced_reason?: EstimateUnpricedReason | null
  /** The request's fields the kind needs and lacks; only for `missing_features`. */
  missing_features?: string[] | null
}

/**
 * Why an author's action has no price: the request lacks a feature its kind
 * needs, or the estimate itself failed.
 */
export type EstimateUnpricedReason =
  | 'missing_features'
  | 'estimate_failed'
  // The price is 0 because there is no work to do.
  | 'nothing_to_do'

export interface BillingSpendingUnits {
  /** Charged to the author. */
  billed_units: number
  /** Borne by the author's benefit or by the platform; never charged. */
  covered_units: number
}

export interface BillingSpendingTask extends BillingSpendingUnits {
  authored_document_id: string
  title: string | null
  reviews: number
}

export interface BillingSpendingCourse extends BillingSpendingUnits {
  course_node_id: string
  title: string | null
  reviews_units: number
  processing_units: number
  preparation_units: number
  tasks: BillingSpendingTask[]
}

/** GET /billing/spending?from&to (inclusive UTC days). */
export interface BillingSpendingResponse {
  period: { from: string; to: string }
  /** While false nothing is charged and every number is 0. */
  charging_enabled: boolean
  totals: BillingSpendingUnits
  courses: BillingSpendingCourse[]
  unlinked: BillingSpendingUnits
}

export interface BillingMoneyAmount {
  /** ISO 4217 code of the batch's currency. */
  currency: string
  /** Whole minor units, rounded once, half up. */
  amount_minor: number
}

export interface BillingMoneyFigures {
  reviews: number
  units: number
  money: BillingMoneyAmount[]
  gift_units: number
}

export interface BillingMoneyStudent extends BillingMoneyFigures {
  student_id: string
  /** Null for a deleted student. */
  display_name: string | null
  deleted: boolean
}

export interface BillingMoneyCourse extends BillingMoneyFigures {
  course_node_id: string
  title: string | null
  students: BillingMoneyStudent[]
}

export interface BillingMoneyTotals extends BillingMoneyFigures {
  excluded_test_reviews: number
}

/** GET /billing/students-money?from&to (inclusive UTC days). */
export interface BillingStudentsMoneyResponse {
  from: string
  to: string
  totals: BillingMoneyTotals
  courses: BillingMoneyCourse[]
  unlinked: BillingMoneyFigures
}

// ── Criteria (mentor-rebuild task 08 / spec CRITERIA-EDITOR) ──

/**
 * Whether a list is in force for the task's current version, and if not, why.
 */
export type CriteriaStatus =
  | 'awaiting_first_submission'
  | 'composing'
  | 'not_composed'
  | 'ready'

/**
 * Why no list is composed for the task's version — the key of the advice.
 */
export type CriteriaReasonCode =
  | 'task_not_processed'
  | 'models_unavailable'
  | 'limit_reached'
  | 'composition_error'
  | 'not_attempted'

/**
 * How much a criterion matters (weight category in OpenAPI: WeightCategory).
 */
export type CriteriaWeight = 'must' | 'should' | 'may'

/**
 * How a criterion is checked (OpenAPI: CheckMethod).
 */
export type CriteriaCheckMethod =
  | 'model_verdict'
  | 'mandatory_points'
  | 'code_test'

/**
 * Which layer a list in force comes from (OpenAPI: CriteriaLayer).
 */
export type CriteriaLayer = 'author' | 'model'

export type ItemScope = 'place' | 'work'

/**
 * One mandatory point of a criterion — one thing a reviewer finds or not.
 */
export interface MandatoryPoint {
  id: string
  text: string
  scope?: ItemScope | null
  // Read-only fields from #772.
  scope_by_author?: boolean | null
  whole_work_sign?: string | null
}

/**
 * One criterion of a task version, as storage keeps it and readers take it.
 */
export interface Criterion {
  id: string
  text: string
  evidence: string
  weight: CriteriaWeight
  check_method: CriteriaCheckMethod
  soft_descent: boolean
  concepts: string[]
  mandatory_points: MandatoryPoint[]
  must_by_author?: boolean | null
  scope?: ItemScope | null
  // Read-only fields from #772.
  scope_by_author?: boolean | null
  whole_work_sign?: string | null
}

/**
 * The list a review of the task's current version uses, and whose it is.
 * OpenAPI schema: CriteriaInForceResponse.
 */
export interface CriteriaInForce {
  layer: CriteriaLayer
  criteria: Criterion[]
}

/**
 * What the author sees about a task's criteria (OpenAPI: CriteriaViewResponse).
 * Returned by GET, POST compose, PUT, and DELETE criteria routes.
 */
export interface CriteriaView {
  status: CriteriaStatus
  reason_code?: CriteriaReasonCode | null
  waiting_submissions?: number
  message?: string | null
  model?: Criterion[] | null
  author?: Criterion[] | null
  in_force?: CriteriaInForce | null
  contradictions?: string[]
  concepts?: string[]
  // Composing by the author. All optional: a server that does not send a field
  // yet reads as false or null.
  /** The guide or the section's description changed since the list was composed. */
  input_changed?: boolean | null
  /** No list for the task's current text, and the previous one can be kept. */
  previous_criteria?: boolean
  /** Works reviewed by the list in force. */
  reviewed_submissions?: number
  /** The price of composing and its cap: no more is deducted. */
  compose_price_units?: number | null
  /** Whether composing is deducted from the author's package. */
  charging_enabled?: boolean
  /** Students cannot submit because there are no criteria. */
  submissions_closed?: boolean
  /** A new list is being composed while the one in force stays. */
  composing_again?: boolean
  /** Why the last composing of a new list failed; a code of CriteriaReasonCode. */
  again_reason_code?: string | null
  /** The guide is longer than what the Mentor reads. */
  author_guide_cut?: boolean
}

// ── Criteria of a section (GET/POST /nodes/{id}/criteria) ──

/** One task of the section or of its subsections. */
export interface NodeCriteriaTask {
  document_id: string
  node_id?: string
  title?: string
  task_type?: AssignmentType
  status: CriteriaStatus
  reason_code?: CriteriaReasonCode | null
  input_changed?: boolean | null
  previous_criteria?: boolean
  author_edit?: boolean
  composing_again?: boolean
  again_reason_code?: string | null
  submissions_closed?: boolean
  compose_price_units?: number | null
}

/** The tasks one press composes for, and the price of all of them. */
export interface NodeCriteriaBatch {
  count: number
  price_units: number | null
}

export interface NodeCriteriaView {
  tasks?: NodeCriteriaTask[]
  missing?: NodeCriteriaBatch
  changed?: NodeCriteriaBatch
  /** Tasks still being composed. */
  composing?: number
  charging_enabled?: boolean
  available_units?: number | null
}

/** Which tasks of a section a press composes for. */
export type NodeCriteriaScope = 'missing' | 'changed'

export interface NodeCriteriaComposeResponse {
  queued: string[]
  skipped: { document_id: string; reason: string }[]
  price_units: number | null
}

/**
 * A mandatory point as the author sends it in an edit of a list.
 * OpenAPI schema: MandatoryPointEdit.
 */
export interface MandatoryPointEdit {
  id?: string | null
  text: string
  scope?: ItemScope | null
}

/**
 * A criterion as the author sends it: the stored form, identifiers optional.
 */
export interface CriterionEdit {
  id?: string | null
  text: string
  evidence: string
  weight: CriteriaWeight
  check_method: CriteriaCheckMethod
  concepts?: string[]
  mandatory_points?: MandatoryPointEdit[]
  must_by_author?: boolean | null
  scope?: ItemScope | null
}

/**
 * Body of PUT /documents/{id}/criteria/override (mentor-rebuild task 08).
 */
export interface CriteriaOverrideRequest {
  criteria: CriterionEdit[]
}

// ── Author interface language (№724) ──

/**
 * Response for GET and PUT /api/v1/author/interface-language.
 * Canonical ISO 639-3 code ("ukr", "eng") or null when never chosen.
 */
export interface AuthorInterfaceLanguageResponse {
  interface_language: string | null
}

/**
 * Request body for PUT /api/v1/author/interface-language.
 */
export interface AuthorInterfaceLanguageRequest {
  language: string
}

// ─── Author-side student submissions & reviews (PR #723, М-3) ───

export type SubmissionPresentationState =
  | 'not_opened'
  | 'not_an_attempt'
  | 'awaiting_funds'
  | 'in_progress'
  | 'reviewed'

export interface SubmissionPresentation {
  state: SubmissionPresentationState
  reason_code?: string | null
}

export interface SubmissionRejection {
  code: string
  details?: string | null
}

export interface SubmissionNotOpened {
  path: string
  reason: string
  size: number
}

export interface SubmissionVerdict {
  passed: boolean
  correctness: string
}

export interface SubmissionDeltaReceipt {
  changed: number
  new: number
  deleted: number
  base_version?: number | null
  latest_version?: number | null
  is_stale: boolean
}

export interface SubmissionFeedbackTouch {
  kind: 'touch'
  value: 'helped' | 'not_helped'
  updated_at: string
}

export interface AuthorStudentHeader {
  student_id: string
  display_name?: string | null
  login?: string | null
}

export interface AuthorStudentEnrollment {
  course_id: string
  course_title: string
  enrolled_at: string
}

export interface AuthorSubmissionListItem {
  id: string
  attempt_no?: number | null
  previous_submission_id?: string | null
  created_at: string
  reviewed_at?: string | null
  course_id: string
  course_title: string
  task_document_id: string
  task_title: string
  task_type?: string | null
  status: string
  presentation: SubmissionPresentation
  score?: number | null
  rejection?: SubmissionRejection | null
  not_opened?: SubmissionNotOpened[]
  recovered_encoding?: string | null
  is_repeat_copy: boolean
  review_language?: string | null
  original_filename?: string | null
  passed?: boolean | null
}

export interface AuthorStudentSubmissions {
  student: AuthorStudentHeader
  enrollments: AuthorStudentEnrollment[]
  items: AuthorSubmissionListItem[]
  total: number
  limit: number
  offset: number
}

export interface AuthorSubmissionStudent {
  student_id: string
  display_name?: string | null
}

export interface AuthorPassRule {
  basis: string
  threshold: number
  required_musts?: number | null
}

export type AuthorCriterionVerdictValue = 'met' | 'not_met' | 'unconfirmed'
export type AuthorRemarkState = 'new' | 'open' | 'fixed' | 'broken'

export interface AuthorCriterionVerdict {
  item_id: string
  item_kind: 'criterion' | 'point'
  text: string
  weight?: CriteriaWeight | null
  must_by_author: boolean
  verdict: AuthorCriterionVerdictValue
  quote?: string | null
  quote_line_start?: number | null
  missing?: string | null
  remark_state?: AuthorRemarkState | null
}

export interface AuthorSubmissionDetail {
  id: string
  attempt_no?: number | null
  previous_submission_id?: string | null
  created_at: string
  reviewed_at?: string | null
  course_id: string
  course_title: string
  task_document_id: string
  task_title: string
  task_type?: string | null
  status: string
  presentation: SubmissionPresentation
  score?: number | null
  rejection?: SubmissionRejection | null
  not_opened?: SubmissionNotOpened[]
  recovered_encoding?: string | null
  is_repeat_copy: boolean
  review_language?: string | null
  original_filename?: string | null
  student: AuthorSubmissionStudent
  verdict?: SubmissionVerdict | null
  structure?: Record<string, unknown> | null
  review_markdown?: string | null
  delta?: SubmissionDeltaReceipt | null
  own_feedback?: SubmissionFeedbackTouch | null
  pass_rule?: AuthorPassRule | null
  criteria: AuthorCriterionVerdict[]
}

export interface AuthorSubmissionFileLink {
  url: string
  expires_at: string
}

export type {
  RemarkComment,
  RemarkCommentAuthor,
  RemarkCommentKind,
  RemarkThread,
  RemarkThreads,
} from '../portal/types'

// ─── Course homework progress overview (PR #746, М-10) ───

export type CourseHomeworkAssignmentType =
  | 'test'
  | 'short_task'
  | 'task'
  | 'project'

export type CourseHomeworkCriterionWeight = 'must' | 'should'

export interface CourseHomeworkCriterion {
  criterion_id: string
  text: string
  weight: CourseHomeworkCriterionWeight
  not_met_students: number
  judged_students: number
  share: number
}

export interface CourseHomeworkAttemptsToPass {
  median: number
  mean: number
}

export interface CourseHomeworkTaskRef {
  task_id: string
  title: string
  task_type: CourseHomeworkAssignmentType
  node_id: string
  node_title: string
}

export interface CourseHomeworkTaskSummary extends CourseHomeworkTaskRef {
  students_submitted: number
  submissions: number
  pass_share: number | null
  average_score: number | null
  attempts_to_pass: CourseHomeworkAttemptsToPass | null
  hardest_criteria: CourseHomeworkCriterion[]
}

export interface CourseHomeworkSummary {
  course_id: string
  course_title: string
  include_test_students: boolean
  excluded_test_students: number
  tasks: CourseHomeworkTaskSummary[]
}

export type CourseHomeworkCellState =
  | 'not_submitted'
  | 'in_review'
  | 'passed'
  | 'not_passed'

export interface CourseHomeworkCell {
  state: CourseHomeworkCellState
  best_score: number | null
  attempts: number
  last_submitted_at: string | null
}

export interface CourseHomeworkStudentRow {
  student_id: string
  display_name: string | null
  login: string | null
  cells: Record<string, CourseHomeworkCell>
}

export interface CourseHomeworkTable {
  course_id: string
  course_title: string
  include_test_students: boolean
  excluded_test_students: number
  tasks: CourseHomeworkTaskRef[]
  students: CourseHomeworkStudentRow[]
  total: number
  limit: number
  offset: number
}


