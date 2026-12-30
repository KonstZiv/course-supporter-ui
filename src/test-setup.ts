// Loaded by vitest (see vitest.config.ts setupFiles). The
// `/vitest` subpath is the vitest-aware entry point — it imports
// `expect` from vitest directly rather than relying on a Jest global,
// so it works with the default vitest 4 config (globals=false).
import '@testing-library/jest-dom/vitest'

import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'
import { forgetDrafts } from './portal/stores/draft'
import { forgetPlaces } from './portal/stores/place'
import { useServiceStatus } from './serviceStatus/store'

// jsdom lays nothing out and has no ResizeObserver; a test that needs one to
// speak up brings its own.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}

// Nothing scrolls either: a test that asks where to brings its own.
Element.prototype.scrollIntoView ??= () => {}

// Nor does it answer media queries. This one knows the queries by width, which
// are all the apps ask: a test sets ``window.innerWidth`` before it renders, or
// sends ``resize`` after it.
window.matchMedia ??= (query: string) => {
  const from = Number(/\(min-width: (\d+)px\)/.exec(query)?.[1])
  return {
    get matches() {
      return window.innerWidth >= from
    },
    addEventListener: (_: string, changed: () => void) => window.addEventListener('resize', changed),
    removeEventListener: (_: string, changed: () => void) =>
      window.removeEventListener('resize', changed),
  } as unknown as MediaQueryList
}

// Global RTL DOM cleanup after every test. With vitest globals=false, RTL
// does not auto-cleanup, so each mounted tree would otherwise leak across
// tests ("found multiple elements"). Registering it here (DD-2.4-M, Task
// 3.2.5a) removes the per-file ``afterEach(cleanup)`` boilerplate. Future
// global hooks (e.g. MSW server lifecycle) belong here too.
afterEach(() => {
  cleanup()
  // A test is a tab of its own: what one keeps in it is no business of the next.
  forgetPlaces()
  forgetDrafts()
  useServiceStatus.setState({
    status: 'ok',
    since: null,
    retryAfter: 15,
    hasSucceeded: false,
    recoveryCount: 0,
    unsaved: false,
  })
})
