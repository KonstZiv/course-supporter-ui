import { useSyncExternalStore } from 'react'

// The stylesheet's ``lg``. What stands where is its business; this is for what
// depends on the width and is not a style: which part of a task is hidden, and
// whether the parts are tabs.
const wide = () => window.matchMedia('(min-width: 1024px)')

function subscribe(changed: () => void): () => void {
  const edge = wide()
  edge.addEventListener('change', changed)
  return () => edge.removeEventListener('change', changed)
}

/** Whether a lesson page is in its one-column form, that of a phone. */
export function usePhone(): boolean {
  return useSyncExternalStore(subscribe, () => !wide().matches)
}
