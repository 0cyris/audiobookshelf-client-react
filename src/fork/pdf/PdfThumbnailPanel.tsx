'use client'

import { rotateSize, type Size } from '@/fork/pdf/layout'
import { drawPage, releaseCanvas } from '@/fork/pdf/PdfPage'
import type { PdfDocumentProxy, PdfRenderTask } from '@/fork/pdf/pdfjs'
import { PDF_STRINGS } from '@/fork/pdf/strings'
import { mergeClasses } from '@/lib/merge-classes'
import { memo, useEffect, useRef, useState, type RefObject } from 'react'

const THUMBNAIL_WIDTH = 130
const LOAD_MARGIN = '200px'

interface PdfThumbnailPanelProps {
  doc: PdfDocumentProxy
  sizes: Size[]
  rotation: number
  page: number
  onSelect: (page: number) => void
}

function PdfThumbnailPanel({ doc, sizes, rotation, page, onSelect }: PdfThumbnailPanelProps) {
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    listRef.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [page])

  return (
    <div ref={listRef} className="flex min-h-0 flex-1 flex-col items-center gap-3 overflow-y-auto p-1">
      {sizes.map((size, index) => (
        <Thumbnail
          key={index}
          doc={doc}
          page={index + 1}
          width={size.width}
          height={size.height}
          rotation={rotation}
          active={index + 1 === page}
          listRef={listRef}
          onSelect={onSelect}
        />
      ))}
    </div>
  )
}

interface ThumbnailProps extends Size {
  doc: PdfDocumentProxy
  page: number
  rotation: number
  active: boolean
  listRef: RefObject<HTMLDivElement | null>
  onSelect: (page: number) => void
}

const Thumbnail = memo(function Thumbnail({ doc, page, width, height, rotation, active, listRef, onSelect }: ThumbnailProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const size = rotateSize({ width, height }, rotation)
  const scale = THUMBNAIL_WIDTH / size.width

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const observer = new IntersectionObserver((entries) => setVisible(entries[entries.length - 1].isIntersecting), {
      root: listRef.current,
      rootMargin: LOAD_MARGIN
    })
    observer.observe(host)
    return () => observer.disconnect()
  }, [listRef])

  useEffect(() => {
    if (!visible) return
    let cancelled = false
    let canvas: HTMLCanvasElement | null = null
    let task: PdfRenderTask | undefined

    const render = async () => {
      const pdfPage = await doc.getPage(page)
      if (cancelled) return
      const drawing = drawPage(pdfPage, pdfPage.getViewport({ scale, rotation: (pdfPage.rotate + rotation) % 360 }))
      canvas = drawing.canvas
      task = drawing.task
      await task.promise
      if (!cancelled) hostRef.current?.append(canvas)
    }
    // Wait, so that a fast scroll does not load every page that it passes
    const timer = setTimeout(() => {
      render().catch((error) => {
        if (!cancelled) console.error(`PdfReader failed to draw thumbnail ${page}`, error)
      })
    }, 100)

    return () => {
      cancelled = true
      clearTimeout(timer)
      task?.cancel()
      releaseCanvas(canvas)
    }
  }, [doc, page, rotation, scale, visible])

  return (
    <button
      type="button"
      className="shrink-0 text-center text-xs tabular-nums"
      aria-label={PDF_STRINGS.pageNumber(page)}
      aria-current={active || undefined}
      onClick={() => onSelect(page)}
    >
      <div
        ref={hostRef}
        className={mergeClasses('relative bg-white/10', active && 'ring-2 ring-yellow-400')}
        style={{ width: THUMBNAIL_WIDTH, height: Math.round(size.height * scale) }}
      />
      <span className="opacity-70">{page}</span>
    </button>
  )
})

export default memo(PdfThumbnailPanel)
