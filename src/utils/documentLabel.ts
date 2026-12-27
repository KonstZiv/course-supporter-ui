import type { AuthoredDocumentSummary } from '../types/api'

/**
 * The name a document is shown by in the course tree: the author's title
 * first, then the title of its summary, then its file name — the order the
 * server names it by for students — then its link, and the kind as a last
 * resort.
 *
 * A test written in the system has no file, and its link is the service
 * marker every such test shares — so without the title every test would
 * read as that marker (task 07c, PRE-FLIGHT §16).
 */
export function documentLabel(
  document: Pick<
    AuthoredDocumentSummary,
    'title' | 'summary_title' | 'filename' | 'source_url' | 'source_type'
  >,
): string {
  return (
    document.title ||
    document.summary_title?.trim() ||
    document.filename ||
    document.source_url ||
    document.source_type
  )
}

/**
 * What a document came from, for the line under its name: the file name, else
 * the address of a link without its scheme. Null when there is neither (a test
 * written in the system) or the name above already says it.
 */
export function documentSource(
  document: Parameters<typeof documentLabel>[0],
): string | null {
  const link = /^https?:\/\//i.test(document.source_url)
    ? document.source_url
    : null
  const source = document.filename || link
  if (!source || source === documentLabel(document)) return null
  return source === link ? link.replace(/^https?:\/\//i, '') : source
}
