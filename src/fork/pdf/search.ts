import type { PagePoint } from '@/fork/pdf/destinations'
import type { PdfTextItem } from '@/fork/pdf/pdfjs'

const EXCERPT_PADDING = 45
export const MIN_QUERY_LENGTH = 2

const LIGATURES: Record<string, string> = {
  '\ufb00': 'ff',
  '\ufb01': 'fi',
  '\ufb02': 'fl',
  '\ufb03': 'ffi',
  '\ufb04': 'ffl',
  '\ufb05': 'st',
  '\ufb06': 'st'
}
const SOFT_HYPHEN = '\u00ad'

export interface PageText {
  raw: string
  /** Where each text item starts in `raw`. The text layer has one element for each item, in the same order. */
  itemStarts: number[]
  normalized: string
  /** Index in `raw` of each normalized character */
  map: number[]
}

export interface TextMatch {
  /** Range in `PageText.raw` */
  start: number
  end: number
  excerpt: string
}

export interface SearchMatch extends TextMatch {
  id: number
  page: number
  itemStarts: number[]
  point?: PagePoint
}

/** Lowercase, drop soft hyphens, expand ligatures and make each whitespace run one space. */
export function normalizeText(raw: string): { text: string; map: number[] } {
  let text = ''
  const map: number[] = []
  for (let i = 0; i < raw.length; i++) {
    const char = raw[i]
    if (char === SOFT_HYPHEN) continue
    const isSpace = /\s/.test(char)
    if (isSpace && text.endsWith(' ')) continue
    const replacement = isSpace ? ' ' : (LIGATURES[char] ?? char.toLowerCase())
    text += replacement
    for (let j = 0; j < replacement.length; j++) map.push(i)
  }
  return { text, map }
}

export function buildPageText(items: Pick<PdfTextItem, 'str' | 'hasEOL'>[]): PageText {
  let raw = ''
  const itemStarts: number[] = []
  for (const item of items) {
    itemStarts.push(raw.length)
    raw += item.str
    if (item.hasEOL) raw += '\n'
  }
  const { text, map } = normalizeText(raw)
  return { raw, itemStarts, normalized: text, map }
}

export function normalizeQuery(query: string): string {
  return normalizeText(query.trim()).text
}

/** @param needle from `normalizeQuery` */
export function findMatches({ raw, normalized, map }: PageText, needle: string): TextMatch[] {
  const matches: TextMatch[] = []
  if (!needle) return matches
  for (let index = normalized.indexOf(needle); index !== -1; index = normalized.indexOf(needle, index + needle.length)) {
    const start = map[index]
    const end = map[index + needle.length - 1] + 1
    const excerpt = raw
      .slice(Math.max(0, start - EXCERPT_PADDING), end + EXCERPT_PADDING)
      .replace(/\s+/g, ' ')
      .trim()
    matches.push({ start, end, excerpt })
  }
  return matches
}

/** Index of the item that contains a position in `raw` */
export function itemIndexAt(itemStarts: number[], position: number): number {
  let low = 0
  let high = itemStarts.length - 1
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (itemStarts[middle] <= position) low = middle
    else high = middle - 1
  }
  return low
}
