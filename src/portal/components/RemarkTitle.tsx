import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

/** How long a title may be, in characters. */
const MOST = 140

/** What of a parsed Markdown is read here. */
interface Node {
  type: string
  value?: string
  alt?: string | null
  children?: Node[]
}
const text = (value: string): Node => ({ type: 'text', value: value.replace(/\s+/g, ' ') })
/** What stands in these begins on a new line. */
const OF_LINES = ['root', 'blockquote', 'list', 'listItem', 'table', 'tableRow']

/** The words and the pieces of code of a Markdown, one after another, without its marks. */
function piecesOf({ type, value, alt, children = [] }: Node): Node[] {
  if (type === 'break') return [text(' ')]
  if (children.length === 0) {
    const piece = text(value ?? alt ?? '')
    return [type === 'inlineCode' || type === 'code' ? { ...piece, type: 'inlineCode' } : piece]
  }
  return children.flatMap((child) =>
    OF_LINES.includes(type) ? [...piecesOf(child), text(' ')] : piecesOf(child),
  )
}

/** The first sentence of them, or as many of its words as there is room for. */
function firstSentence(pieces: Node[]): Node[] {
  const whole = pieces.map((piece) => piece.value).join('')
  // No sentence ends within a piece of code, and it is not cut, were it only to fit.
  const words = pieces
    .map(({ type, value = '' }) => (type === 'text' ? value : 'x'.repeat(value.length)))
    .join('')
  let end = (/[.!?](?=\s|$)/.exec(words)?.index ?? whole.length) + 1
  const cut = words.slice(0, end).trimEnd().length > MOST
  if (cut) {
    const gap = [words, whole].map((of) => of.lastIndexOf(' ', MOST)).find((at) => at > 0)
    end = words.slice(0, gap ?? MOST).replace(/[\s,;:—–(«"-]+$/, '').length
  }
  const sentence: Node[] = []
  for (const { type, value = '' } of pieces) {
    sentence.push({ type, value: value.slice(0, Math.max(0, end)) })
    end -= value.length
  }
  return [...sentence.filter((piece) => piece.value !== ''), ...(cut ? [text('…')] : [])]
}

/** Puts the first sentence in place of the whole Markdown. */
const titleOnly = () => (tree: Node) => {
  tree.children = [{ type: 'paragraph', children: firstSentence(piecesOf(tree)) }]
}

/** What a remark is called over the replies to it: its first sentence, its code as code. */
export function RemarkTitle({ what }: { what: string }) {
  return (
    <div className="break-words text-sm font-medium text-ink [&_code]:rounded [&_code]:bg-canvas-dark [&_code]:px-1">
      <Markdown remarkPlugins={[remarkGfm, titleOnly]}>{what}</Markdown>
    </div>
  )
}
