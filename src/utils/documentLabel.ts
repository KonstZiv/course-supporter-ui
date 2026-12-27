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
