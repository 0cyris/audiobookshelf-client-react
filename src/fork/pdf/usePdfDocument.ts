'use client'

import type { Size } from '@/fork/pdf/layout'
import { loadPdfJs, openPdf, type PdfDocumentProxy, type PdfJsLib, type PdfLoadingTask } from '@/fork/pdf/pdfjs'
import { useEffect, useState } from 'react'

const SIZE_CHUNK = 20

export interface LoadedPdf {
  lib: PdfJsLib
  doc: PdfDocumentProxy
  /** Size of each page at scale 1. Starts as a guess and is replaced when all sizes are known. */
  sizes: Size[]
}

async function readPageSize(doc: PdfDocumentProxy, page: number): Promise<Size> {
  const { width, height } = (await doc.getPage(page)).getViewport({ scale: 1 })
  return { width, height }
}

/**
 * Open a PDF. The reader can show the first page before all page sizes are known: reading them
 * needs many small requests in a large file.
 */
export function usePdfDocument(url: string, startPage: number): { pdf: LoadedPdf | null; error: unknown } {
  const [pdf, setPdf] = useState<LoadedPdf | null>(null)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    let cancelled = false
    const abort = new AbortController()
    let task: PdfLoadingTask | undefined

    const fail = (loadError: unknown) => {
      if (cancelled) return
      console.error('PdfReader failed to load the document', loadError)
      setPdf(null)
      setError(loadError)
    }

    const load = async () => {
      const lib = await loadPdfJs()
      if (cancelled) return
      task = await openPdf(lib, url, abort.signal, fail)
      const doc = await task.promise
      if (cancelled) return

      const guess = await readPageSize(doc, Math.min(startPage, doc.numPages))
      if (cancelled) return
      setPdf({ lib, doc, sizes: Array.from({ length: doc.numPages }, () => guess) })

      const sizes: Size[] = []
      while (sizes.length < doc.numPages) {
        const first = sizes.length + 1
        const count = Math.min(SIZE_CHUNK, doc.numPages - sizes.length)
        sizes.push(...(await Promise.all(Array.from({ length: count }, (_, i) => readPageSize(doc, first + i)))))
        if (cancelled) return
      }
      if (sizes.some((size) => size.width !== guess.width || size.height !== guess.height)) setPdf({ lib, doc, sizes })
    }

    load().catch(fail)

    return () => {
      cancelled = true
      abort.abort()
      setPdf(null)
      setError(null)
      void task?.destroy()
    }
    // startPage is only the first guess
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url])

  return { pdf, error }
}
