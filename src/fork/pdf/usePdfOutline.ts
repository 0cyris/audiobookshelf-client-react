'use client'

import { resolveDestination, type PdfTarget } from '@/fork/pdf/destinations'
import { flattenOutline, type OutlineItem } from '@/fork/pdf/outline'
import type { PdfDocumentProxy } from '@/fork/pdf/pdfjs'
import { useEffect, useState } from 'react'

const PARALLEL_LOOKUPS = 8
const UPDATE_EVERY = 100

/** Load the outline. The page numbers come later, because a large outline needs hundreds of lookups. */
export function usePdfOutline(doc: PdfDocumentProxy | undefined): { items: OutlineItem[]; targets: ReadonlyMap<number, PdfTarget> } {
  const [items, setItems] = useState<OutlineItem[]>([])
  const [targets, setTargets] = useState<ReadonlyMap<number, PdfTarget>>(new Map())

  useEffect(() => {
    if (!doc) return
    let cancelled = false

    const load = async () => {
      const outline = flattenOutline((await doc.getOutline()) ?? [])
      if (cancelled) return
      setItems(outline)

      const found = new Map<number, PdfTarget>()
      let next = 0
      const lookUp = async () => {
        while (next < outline.length && !cancelled) {
          const item = outline[next++]
          const target = item.dest ? await resolveDestination(doc, item.dest) : null
          if (!target || cancelled) continue
          found.set(item.id, target)
          if (found.size % UPDATE_EVERY === 0) setTargets(new Map(found))
        }
      }
      await Promise.all(Array.from({ length: PARALLEL_LOOKUPS }, lookUp))
      if (!cancelled) setTargets(found)
    }

    load().catch((error) => {
      if (!cancelled) console.error('PdfReader failed to load the outline', error)
    })
    return () => {
      cancelled = true
      setItems([])
      setTargets(new Map())
    }
  }, [doc])

  return { items, targets }
}
