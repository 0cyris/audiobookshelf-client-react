'use client'

import { toPagePoint } from '@/fork/pdf/destinations'
import type { PdfDocumentProxy, PdfPageProxy, PdfTextItem } from '@/fork/pdf/pdfjs'
import { buildPageText, findMatches, itemIndexAt, MIN_QUERY_LENGTH, normalizeQuery, type PageText, type SearchMatch } from '@/fork/pdf/search'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

/** Show new results and let the browser draw after this time */
const UPDATE_INTERVAL_MS = 100

interface SearchablePage {
  pdfPage: PdfPageProxy
  items: PdfTextItem[]
  text: PageText
}

export interface PdfSearch {
  /** The query of the current results. Empty when there is no search. */
  query: string
  results: SearchMatch[]
  resultsByPage: Map<number, SearchMatch[]>
  /** The last page searched, or null when the search is complete */
  progress: number | null
  activeId: number | null
  setActiveId: (id: number | null) => void
  run: (query: string) => void
}

export function usePdfSearch(doc: PdfDocumentProxy | undefined): PdfSearch {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchMatch[]>([])
  const [progress, setProgress] = useState<number | null>(null)
  const [activeId, setActiveId] = useState<number | null>(null)
  const pagesRef = useRef(new Map<number, SearchablePage>())
  const runIdRef = useRef(0)

  const run = useCallback(
    (input: string) => {
      const runId = ++runIdRef.current
      const needle = normalizeQuery(input)
      setResults([])
      setActiveId(null)
      if (!doc || needle.length < MIN_QUERY_LENGTH) {
        setQuery('')
        setProgress(null)
        return
      }
      setQuery(input.trim())
      setProgress(0)

      const readPage = async (page: number): Promise<SearchablePage> => {
        const cached = pagesRef.current.get(page)
        if (cached) return cached
        const pdfPage = await doc.getPage(page)
        const items = (await pdfPage.getTextContent()).items.filter((item): item is PdfTextItem => item.str !== undefined)
        const entry = { pdfPage, items, text: buildPageText(items) }
        pagesRef.current.set(page, entry)
        return entry
      }

      const searchAll = async () => {
        const found: SearchMatch[] = []
        let lastUpdate = performance.now()
        for (let page = 1; page <= doc.numPages; page++) {
          try {
            const { pdfPage, items, text } = await readPage(page)
            for (const match of findMatches(text, needle)) {
              const item = items[itemIndexAt(text.itemStarts, match.start)]
              const point = toPagePoint(pdfPage, item.transform[4], item.transform[5] + item.height)
              found.push({ ...match, id: found.length, page, itemStarts: text.itemStarts, point })
            }
          } catch (error) {
            if (runIdRef.current === runId) console.error(`PdfReader failed to search page ${page}`, error)
          }
          if (runIdRef.current !== runId) return
          if (performance.now() - lastUpdate > UPDATE_INTERVAL_MS) {
            setResults(found.slice())
            setProgress(page)
            await new Promise((resolve) => setTimeout(resolve))
            if (runIdRef.current !== runId) return
            lastUpdate = performance.now()
          }
        }
        setResults(found)
        setProgress(null)
      }
      void searchAll()
    },
    [doc]
  )

  useEffect(() => {
    const pages = pagesRef.current
    const runId = runIdRef
    return () => {
      runId.current++
      pages.clear()
    }
  }, [doc])

  const resultsByPage = useMemo(() => Map.groupBy(results, (match) => match.page), [results])

  return useMemo(() => ({ query, results, resultsByPage, progress, activeId, setActiveId, run }), [query, results, resultsByPage, progress, activeId, run])
}
