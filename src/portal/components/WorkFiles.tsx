import { useEffect, useId, useRef, useState, type DragEvent as ReactDragEvent } from 'react'
import { File as FileIcon, X } from 'lucide-react'
import { clsx } from 'clsx'
import { useT } from '../../i18n/LanguageContext'
import { reveal } from '../reveal'
import { FOLDER } from '../work'

const carriesFiles = (data: DataTransfer | null) => !!data?.types.includes('Files')

/** What was dropped; a folder is marked as one, to be refused under its name. */
function droppedFiles({ files, items }: DataTransfer): File[] {
  const folder = [...items]
    .filter((item) => item.kind === 'file')
    .map((item) => item.webkitGetAsEntry?.()?.isDirectory)
  return [...files].map((file, i) =>
    folder[i] ? new File([], file.name, { type: FOLDER }) : file,
  )
}

/**
 * The files of a work: a row for each with a cross that removes it, a button that
 * adds, and a frame to drag them into. The button is the label of the browser's
 * own field, which is there for the keyboard and a screen reader. A project is
 * one archive (``single``): another takes its place.
 */
export function WorkFiles({
  files,
  onChange,
  single,
  accept,
  locked,
  problemOf,
  together,
}: {
  files: File[]
  onChange: (files: File[]) => void
  single: boolean
  accept: string | undefined
  /** The work is on its way: what is on screen is what was sent. */
  locked: boolean
  problemOf: (file: File) => string | null
  /** What is wrong with all of them at once. */
  together: string | null
}) {
  const t = useT()
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)

  // A file let go past the frame would be opened by the browser in place of the
  // page, and everything written on it lost.
  useEffect(() => {
    const hold = (e: DragEvent) => {
      if (e.defaultPrevented || !carriesFiles(e.dataTransfer)) return
      e.preventDefault()
      e.dataTransfer!.dropEffect = 'none'
    }
    window.addEventListener('dragover', hold)
    window.addEventListener('drop', hold)
    return () => {
      window.removeEventListener('dragover', hold)
      window.removeEventListener('drop', hold)
    }
  }, [])

  const add = (added: File[]) => {
    if (added.length === 0) return
    // A file of the same name takes the place of the one before, where it stood.
    const all = single ? added : [...files, ...added]
    onChange([...new Map(all.map((file) => [file.name, file])).values()])
  }
  const onDragOver = (e: ReactDragEvent) => {
    if (locked || !carriesFiles(e.dataTransfer)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    setOver(true)
  }
  const onDrop = (e: ReactDragEvent) => {
    setOver(false)
    if (locked || !carriesFiles(e.dataTransfer)) return
    e.preventDefault()
    // Several archives for a project too: which of them it is, the student says.
    add(droppedFiles(e.dataTransfer))
  }

  const chosen = files.length > 0
  let name = t(chosen ? 'portal.files.add' : 'portal.files.choose')
  if (single) name = t(chosen ? 'portal.files.changeArchive' : 'portal.files.chooseArchive')
  return (
    <div className="space-y-3">
      <p id={`${id}-hint`} className="text-ink-light">
        {t(single ? 'portal.files.oneArchive' : 'portal.files.several')}
      </p>
      <div
        data-drop
        onDragOver={onDragOver}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
        onDrop={onDrop}
        className={clsx(
          'rounded-xl border-2 border-dashed p-3',
          over ? 'border-navy bg-navy-pale' : 'border-navy/40',
        )}
      >
        <div aria-live="polite">
          {chosen && (
            <ul className="mb-2">
              {files.map((file, i) => {
                const problem = problemOf(file)
                const problemId = `${id}-problem-${i}`
                return (
                  <li key={file.name}>
                    <div className="flex items-center gap-2 py-0.5">
                      <FileIcon size={18} className="shrink-0 text-navy" aria-hidden />
                      <span className="min-w-0 flex-1 py-1 font-medium text-ink [overflow-wrap:anywhere]">
                        {file.name}
                      </span>
                      <button
                        type="button"
                        aria-label={t('portal.files.remove', { name: file.name })}
                        aria-describedby={problem === null ? undefined : problemId}
                        disabled={locked}
                        onClick={() => {
                          onChange(files.filter((other) => other !== file))
                          // The row goes, and the focus with it.
                          input.current?.focus({ preventScroll: true })
                        }}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-light
                                   hover:bg-canvas-dark/50 disabled:opacity-50 max-lg:h-11 max-lg:w-11"
                      >
                        <X size={18} aria-hidden />
                      </button>
                    </div>
                    {problem !== null && (
                      <p ref={reveal} id={problemId} className="pb-2 text-sm text-coral">
                        {problem}
                      </p>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
        <div className="relative">
          <input
            ref={input}
            id={`${id}-input`}
            type="file"
            multiple={!single}
            accept={accept}
            disabled={locked}
            aria-describedby={`${id}-hint`}
            onChange={(e) => {
              add([...(e.target.files ?? [])])
              // The same file chosen again, corrected, is a change too.
              e.target.value = ''
            }}
            className="peer sr-only"
          />
          <label
            htmlFor={`${id}-input`}
            className="btn border border-canvas-dark bg-white text-ink hover:bg-canvas-dark/50 max-lg:min-h-11
                       peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-[3px]
                       peer-focus-visible:outline-navy peer-disabled:cursor-not-allowed peer-disabled:opacity-50"
          >
            {name}
          </label>
        </div>
      </div>
      <div aria-live="polite" className="empty:hidden">
        {together !== null && <p className="text-sm text-coral">{together}</p>}
      </div>
    </div>
  )
}
