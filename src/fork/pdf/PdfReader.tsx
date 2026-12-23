'use client'

import type EreaderOverlay from '@/components/ereader/EreaderOverlay'
import { isAbsModalOpen } from '@/components/modals/Modal'
import LoadingIndicator from '@/components/ui/LoadingIndicator'
import { useMediaContext } from '@/contexts/MediaContext'
import {
  adjacentPage,
  computeLayout,
  nextZoomLevel,
  PAGE_GAP,
  pageAtScroll,
  rowIndexForPage,
  visiblePages,
  type RenderMode,
  type Size,
  type Zoom
} from '@/fork/pdf/layout'
import PdfPage from '@/fork/pdf/PdfPage'
import PdfToolbar from '@/fork/pdf/PdfToolbar'
import { loadPdfSettings, savePdfSettings } from '@/fork/pdf/settings'
import { PDF_STRINGS } from '@/fork/pdf/strings'
import { usePdfDocument } from '@/fork/pdf/usePdfDocument'
import { usePdfProgress } from '@/fork/pdf/usePdfProgress'
import { withBasePath } from '@/lib/basePath'
import { parseResumePage } from '@/lib/ereader/ereaderEbook'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps } from 'react'
import { createPortal } from 'react-dom'

export default function PdfReader({ libraryItemId, title, fileId, keepProgress = true, savedEbookLocation, onClose }: ComponentProps<typeof EreaderOverlay>) {
  const { isPlayerFullscreen } = useMediaContext()
  const [savedPage] = useState(() => (keepProgress ? parseResumePage(savedEbookLocation, 'pdf') : undefined) ?? 1)
  const url = withBasePath(`/internal-api/fork/items/${encodeURIComponent(libraryItemId)}/ebook${fileId ? `/${encodeURIComponent(fileId)}` : ''}`)
  const { pdf, error } = usePdfDocument(url, savedPage)
  const numPages = pdf?.doc.numPages ?? 0

  const [initialSettings] = useState(loadPdfSettings)
  const [renderMode, setRenderMode] = useState<RenderMode>(initialSettings.renderMode)
  const [zoom, setZoom] = useState<Zoom>(initialSettings.zoomMode === 'custom' ? { mode: 'custom', scale: 1 } : { mode: initialSettings.zoomMode })
  const rotation = 0

  const [page, setPage] = useState(savedPage)
  const [scrollTop, setScrollTop] = useState(0)
  const [container, setContainer] = useState<Size | null>(null)
  const viewerRef = useRef<HTMLDivElement>(null)
  /** What stays in place when the layout changes: a page and how far down that page the view starts (0 to 1) */
  const anchorRef = useRef({ page: savedPage, fraction: 0 })
  /** The scroll position that the reader itself set. It keeps `page` at the requested page. */
  const ownScrollTopRef = useRef<number | null>(null)

  usePdfProgress(libraryItemId, page, numPages, savedPage, keepProgress)

  useEffect(() => {
    savePdfSettings({ renderMode, zoomMode: zoom.mode })
  }, [renderMode, zoom.mode])

  useLayoutEffect(() => {
    const viewer = viewerRef.current
    if (!viewer) return
    const measure = () => setContainer({ width: viewer.clientWidth, height: viewer.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(viewer)
    return () => observer.disconnect()
  }, [])

  const layout = useMemo(
    () => (pdf && container?.width ? computeLayout({ sizes: pdf.sizes, rotation, renderMode, zoom, container }) : null),
    [pdf, container, renderMode, zoom, rotation]
  )

  const scrollToAnchor = useCallback(() => {
    const viewer = viewerRef.current
    if (!viewer || !layout) return
    const { page: anchorPage, fraction } = anchorRef.current
    const row = layout.rows[rowIndexForPage(layout, anchorPage)]
    viewer.scrollTop = row.top - PAGE_GAP + fraction * row.height
    ownScrollTopRef.current = viewer.scrollTop
    setScrollTop(viewer.scrollTop)
  }, [layout])

  useLayoutEffect(scrollToAnchor, [scrollToAnchor])

  const goToPage = useCallback(
    (target: number) => {
      const next = Math.max(1, Math.min(numPages, target))
      anchorRef.current = { page: next, fraction: 0 }
      setPage(next)
      scrollToAnchor()
    },
    [numPages, scrollToAnchor]
  )

  const handleScroll = () => {
    const viewer = viewerRef.current
    if (!viewer || !layout) return
    const top = viewer.scrollTop
    setScrollTop(top)
    if (ownScrollTopRef.current !== null && Math.abs(top - ownScrollTopRef.current) < 2) return
    ownScrollTopRef.current = null

    const current = renderMode === 'single' ? page : pageAtScroll(layout, top, viewer.clientHeight)
    const row = layout.rows[rowIndexForPage(layout, current)]
    // Can be negative when the end of the previous page is still at the top
    anchorRef.current = { page: current, fraction: (top + PAGE_GAP - row.top) / row.height }
    setPage(current)
  }

  const step = useCallback(
    (direction: 1 | -1) => {
      const target = layout && adjacentPage(layout, page, direction)
      if (target) goToPage(target)
    },
    [goToPage, layout, page]
  )

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isPlayerFullscreen || isAbsModalOpen() || event.ctrlKey || event.metaKey || event.altKey) return
      const inInput = event.target instanceof HTMLInputElement
      if (event.key === 'Escape') onClose()
      else if (!inInput && event.key === 'ArrowLeft') step(-1)
      else if (!inInput && event.key === 'ArrowRight') step(1)
      else return
      event.preventDefault()
      // The audio player uses the same keys
      event.stopPropagation()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [isPlayerFullscreen, onClose, step])

  if (typeof document === 'undefined') return null

  const singleRow = layout && renderMode === 'single' ? layout.rows[rowIndexForPage(layout, page)] : null
  const boxes = !layout || !container ? [] : (singleRow?.pages ?? visiblePages(layout, scrollTop, container.height))
  const contentHeight = singleRow ? singleRow.height + PAGE_GAP * 2 : layout?.height
  const zoomBy = (direction: 1 | -1) => {
    const scale = layout && nextZoomLevel(layout.scale, direction)
    return scale ? () => setZoom({ mode: 'custom', scale }) : undefined
  }

  return createPortal(
    <div
      inert={isPlayerFullscreen}
      role="dialog"
      aria-label={title}
      className="safe-px bg-bg text-foreground fixed inset-x-0 top-0 bottom-(--media-player-height) z-80 flex flex-col"
    >
      <header className="flex h-12 shrink-0 items-center gap-3 px-3">
        <h1 className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</h1>
        <button type="button" className="material-symbols text-2xl opacity-80 hover:opacity-100" onClick={onClose} aria-label={PDF_STRINGS.close}>
          close
        </button>
      </header>
      <main className="bg-primary relative min-h-0 flex-1">
        {/* Focusable, so that the browser's own scroll keys operate */}
        <div ref={viewerRef} tabIndex={-1} className="absolute inset-0 overflow-auto outline-hidden" onScroll={handleScroll} data-pdf-viewer>
          {pdf && layout && (
            <div className="relative" style={{ width: layout.width, height: contentHeight }}>
              {boxes.map((box) => (
                <PdfPage key={box.page} lib={pdf.lib} doc={pdf.doc} box={box} scale={layout.scale} rotation={rotation} />
              ))}
            </div>
          )}
        </div>
        {!pdf && (
          <div className="absolute inset-0 flex items-center justify-center p-8">
            {error ? <p className="text-error text-center text-lg">{PDF_STRINGS.loadFailed}</p> : <LoadingIndicator variant="inline" />}
          </div>
        )}
      </main>
      {layout && (
        <PdfToolbar
          page={page}
          numPages={numPages}
          scale={layout.scale}
          zoomMode={zoom.mode}
          renderMode={renderMode}
          onGoToPage={goToPage}
          onPrevious={adjacentPage(layout, page, -1) ? () => step(-1) : undefined}
          onNext={adjacentPage(layout, page, 1) ? () => step(1) : undefined}
          onZoomOut={zoomBy(-1)}
          onZoomIn={zoomBy(1)}
          onZoomChange={setZoom}
          onRenderModeChange={setRenderMode}
        />
      )}
    </div>,
    document.body
  )
}
