// Everything the apps keep in the user's browser, in one place. The privacy
// policy describes this surface: a new key, a changed key or a new module
// that touches browser storage is a change to what the policy must say.
// src/privacy/browserStorage.test.ts holds the code to this list.
//
// The values are what existing browsers already hold: changing one logs
// every user out.
export const STORAGE_KEYS = {
  /** Author app: the API key the author signed in with. */
  authorApiKey: 'cs_api_key',
  /** Portal: the student's session token. */
  portalToken: 'cs_portal_token',
  /** Portal: the author space (tenant) the student signed in to. */
  portalTenant: 'cs_portal_tenant',
  /** Portal: the student's identifier. */
  portalStudent: 'cs_portal_student',
  /** Portal: the student's display name. */
  portalName: 'cs_portal_name',
  /** Author app: the "already seen" flag of the roles intro dialog. */
  rolesIntroSeen: 'cs_roles_intro_seen',
  /** Portal: the language of the pages the reader chose (a language code: "en"). */
  portalLanguage: 'cs_ui_language',
  /** Author app: the language of the panel pages the author chose (a language code: "en"). */
  panelLanguage: 'cs_panel_language',
  /**
   * Portal, `sessionStorage`: where the student was on the course and lesson
   * pages — by the entry of the tab's history, pixels scrolled, the slide, the
   * part of a task open and the id of the attempt shown; the ids of the sections
   * unfolded or folded; and, by the id of the material, the second a video or a
   * recording was left at, with the student's identifier, so that no one else is
   * taken there. Never sent; gone with the tab and the session.
   */
  portalPlaces: 'cs_portal_places',
  /**
   * Portal, `sessionStorage`: what the student has begun and not sent, by the id
   * of the task — the comment to the work, the review language they picked, the
   * ticks of a test and the version of it; and the student's identifier, so that
   * no one else is shown it. No files and no names of files. Never sent; gone
   * when the work is accepted, and with the tab and the session.
   */
  portalDrafts: 'cs_portal_drafts',
} as const

/** The only modules that may touch `localStorage` (paths from the repo root). */
export const STORAGE_MODULES = [
  'src/stores/auth.ts',
  'src/portal/stores/session.ts',
  'src/components/ui/rolesIntro.ts',
  'src/portal/stores/language.ts',
  'src/stores/panelLanguage.ts',
] as const

/** The only modules that may touch `sessionStorage`, which a tab takes with it. */
export const TAB_STORAGE_MODULES = [
  'src/portal/stores/place.ts',
  'src/portal/stores/draft.ts',
] as const
