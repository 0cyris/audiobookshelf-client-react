import '@/fork/pdf/highlights.css'
import { itemIndexAt, type SearchMatch } from '@/fork/pdf/search'

/** Keep these names the same as in highlights.css */
const MATCH_HIGHLIGHT = 'fork-pdf-match'
const ACTIVE_HIGHLIGHT = 'fork-pdf-match-active'

function getHighlight(name: string, priority: number): Highlight {
  let highlight = CSS.highlights.get(name)
  if (!highlight) {
    highlight = new Highlight()
    highlight.priority = priority
    CSS.highlights.set(name, highlight)
  }
  return highlight
}

function matchRange(textDivs: HTMLElement[], { itemStarts, start, end }: SearchMatch): Range | null {
  const place = (position: number) => {
    const index = itemIndexAt(itemStarts, position)
    const node = textDivs[index]?.firstChild
    // A position after the text is the line break between two items
    return node instanceof Text ? { node, offset: Math.min(position - itemStarts[index], node.length) } : null
  }
  const from = place(start)
  const to = place(end - 1)
  if (!from || !to) return null
  const range = document.createRange()
  range.setStart(from.node, from.offset)
  range.setEnd(to.node, Math.min(to.offset + 1, to.node.length))
  return range
}

/**
 * Mark search matches in a text layer. The CSS Highlight API marks a match across several
 * elements and does not change the elements, so the user's text selection stays.
 */
export function highlightMatches(textDivs: HTMLElement[], matches: SearchMatch[], activeId: number | null): () => void {
  if (typeof Highlight === 'undefined') return () => {}
  const added: [Highlight, Range][] = []
  for (const match of matches) {
    const range = matchRange(textDivs, match)
    if (!range) continue
    const highlight = match.id === activeId ? getHighlight(ACTIVE_HIGHLIGHT, 1) : getHighlight(MATCH_HIGHLIGHT, 0)
    highlight.add(range)
    added.push([highlight, range])
  }
  return () => added.forEach(([highlight, range]) => highlight.delete(range))
}
