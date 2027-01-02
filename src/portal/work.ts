// From the files a student chose to the one file the server takes, and what can
// be said of them before anything is sent.

import { zipSync } from 'fflate'
import type { Language } from '../i18n/languages'
import { translate } from '../i18n/translate'
import { formatFileSize } from './rejectionReasons'
import type { SubmissionPolicyEntry } from './types'

/** Files the browser no longer reads: changed, moved or deleted since they were chosen. */
export class UnreadableFiles extends Error {
  constructor(public files: readonly File[]) {
    super(`cannot read ${files.map((f) => f.name).join(', ')}`)
    this.name = 'UnreadableFiles'
  }
}

/**
 * By code units, the same on every device; dotfiles after the others, and last the
 * names that begin like a file of secrets. The server does not open an upload
 * called so, and ".env.example + main.py.zip" or "id_rsa + main.py.zip" would be.
 */
function inOrder(names: readonly string[]): string[] {
  const rank = (name: string) =>
    /^(\.env|id_(rsa|ecdsa|ed25519))/i.test(name) ? 2 : Number(name.startsWith('.'))
  return [...names].sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1))
}

const NAME_MAX_CHARS = 60

/** Without the hidden characters of a file's name: the server names the file then. */
export function archiveName(names: readonly string[]): string {
  const [first, ...others] = inOrder(names.map((name) => name.replace(/\p{C}/gu, '')))
  const all = [first, ...others].join(' + ')
  return `${all.length <= NAME_MAX_CHARS ? all : `${first} + ${others.length}`}.zip`
}

/**
 * What goes to the server, for the price and for the review alike: the file
 * itself or, of several, one archive. The server knows the same work by its
 * bytes and does not charge for it twice, so the archive of the same files is
 * the same to the byte: their order and date are fixed here (a zip keeps local
 * time, hence a local date), and they are not compressed. Compressed, a report of
 * a thousand lines alike is a zip bomb to the server. Throws ``UnreadableFiles``.
 */
export async function workOf(files: readonly File[]): Promise<File> {
  const alone = files.length === 1
  const read = await Promise.allSettled(
    // Of a file sent as it is a byte will do: the browser looks at the whole of it.
    files.map((file) => (alone ? file.slice(0, 1) : file).arrayBuffer()),
  )
  const unreadable = files.filter((_, i) => read[i]!.status === 'rejected')
  if (unreadable.length > 0) throw new UnreadableFiles(unreadable)
  if (alone) return files[0]!

  const content = new Map(
    read.map((r, i) => [
      files[i]!.name,
      new Uint8Array((r as PromiseFulfilledResult<ArrayBuffer>).value),
    ]),
  )
  const names = inOrder([...content.keys()])
  const archive = zipSync(Object.fromEntries(names.map((name) => [name, content.get(name)!])), {
    level: 0,
    mtime: new Date(1980, 0, 1),
  })
  return new File([archive], archiveName(names), { type: 'application/zip' })
}

/** The type given to a folder that was dropped: a browser hands it over as a file. */
export const FOLDER = 'inode/directory'

// Read by the server on their own and not inside an archive, where they would be
// left closed: the student would pay for a review that has not seen them.
const DOCUMENTS = ['.docx', '.pdf']
const ARCHIVES = ['.zip', '.gz', '.tgz']

/**
 * As the server reads it: the last one, and none in "Makefile" or ".env". Nor in
 * the two it opens by their names; ".env.example" the portal itself asks for in
 * place of a file of secrets.
 */
function extensionOf(name: string): string | null {
  if (name === '.env.example' || name.startsWith('Dockerfile.')) return null
  return /^.+(\.[^.]+)$/s.exec(name.normalize('NFKC').toLowerCase())?.[1] ?? null
}

/**
 * Whether the server opens the file as an archive, the only form of a project: by
 * the end of its name, "Dockerfile.zip" too. A ".gz" that is not a ".tar.gz" is one
 * file packed: the server takes it and then cannot open it.
 */
export const isArchive = ({ name }: File) =>
  /\.(zip|tgz|tar\.gz)$/.test(name.normalize('NFKC').toLowerCase())

/** Why this file cannot be sent among these; null — as far as is known here, it can. */
export function fileProblem(
  language: Language,
  file: File,
  files: readonly File[],
  policy: SubmissionPolicyEntry | null,
): string | null {
  const extension = extensionOf(file.name)
  const refused = extension !== null && policy !== null && !policy.accept.includes(extension)
  if (refused || file.type === FOLDER) {
    return translate(language, 'portal.reason.wholeFile.forbiddenType.what')
  }
  if (files.length > 1) {
    if (extension !== null && DOCUMENTS.includes(extension)) {
      return translate(language, 'portal.files.documentAlone')
    }
    if (extension !== null && ARCHIVES.includes(extension)) {
      return translate(language, 'portal.files.archiveAlone')
    }
    // Several go as an archive, and the server refuses it whole for one such file.
    if (policy?.max_member_bytes !== undefined && file.size > policy.max_member_bytes) {
      const max = formatFileSize(language, policy.max_member_bytes)
      return translate(language, 'portal.files.tooLargeForSeveral', { max })
    }
  } else if (policy !== null && file.size > policy.max_bytes) {
    const max = formatFileSize(language, policy.max_bytes)
    return translate(language, 'portal.submit.fileTooLarge', { max })
  }
  return null
}

/** Whether several files are too large together: as they are, or packed (``archive``). */
export function togetherProblem(
  language: Language,
  files: readonly File[],
  archive: File | null,
  policy: SubmissionPolicyEntry | null,
): string | null {
  if (policy === null || files.length < 2) return null
  const size = files.reduce((sum, file) => sum + file.size, 0)
  if (Math.max(size, archive?.size ?? 0) <= policy.max_bytes) return null
  const max = formatFileSize(language, policy.max_bytes)
  return translate(language, 'portal.files.tooLargeTogether', { max })
}
