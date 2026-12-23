'use client'

import type EreaderOverlay from '@/components/ereader/EreaderOverlay'
import { isAbsModalOpen } from '@/components/modals/Modal'
import LoadingIndicator from '@/components/ui/LoadingIndicator'
import { useMediaContext } from '@/contexts/MediaContext'
import { resolveDestination, rotatedY, type PdfTarget } from '@/fork/pdf/destinations'
import { adjacentPage, nextZoomLevel, PAGE_GAP, rowIndexForPage, visiblePages, type RenderMode, type Zoom } from '@/fork/pdf/layout'
import { activeOutlineId, visibleOutlineId, type OutlineItem } from '@/fork/pdf/outline'
import PdfIconButton from '@/fork/pdf/PdfIconButton'
import PdfOutlinePanel from '@/fork/pdf/PdfOutlinePanel'
import PdfPage from '@/fork/pdf/PdfPage'
import PdfSearchPanel from '@/fork/pdf/PdfSearchPanel'
import PdfSettingsModal from '@/fork/pdf/PdfSettingsModal'
import PdfThumbnailPanel from '@/fork/pdf/PdfThumbnailPanel'
import PdfToolbar from '@/fork/pdf/PdfToolbar'
import type { SearchMatch } from '@/fork/pdf/search'
import { loadPdfSettings, savePdfSettings } from '@/fork/pdf/settings'
import { PDF_STRINGS } from '@/fork/pdf/strings'
import { usePdfDocument } from '@/fork/pdf/usePdfDocument'
import { usePdfGestures } from '@/fork/pdf/usePdfGestures'
import { usePdfOutline } from '@/fork/pdf/usePdfOutline'
import { usePdfProgress } from '@/fork/pdf/usePdfProgress'
import { usePdfSearch } from '@/fork/pdf/usePdfSearch'
import { usePdfView } from '@/fork/pdf/usePdfView'
import { withBasePath } from '@/lib/basePath'
import { parseResumePage } from '@/lib/ereader/ereaderEbook'
import { mergeClasses } from '@/lib/merge-classes'
import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react'
import { createPortal } from 'react-dom'

type SidebarTab = 'outline' | 'search' | 'pages'

const SIDEBAR_TABS: { tab: SidebarTab; label: string }[] = [
  { tab: 'outline', label: PDF_STRINGS.outline },
  { tab: 'search', label: PDF_STRINGS.search },
  { tab: 'pages', label: PDF_STRINGS.pages }
]
/** The part of the view above a search match, and the part in which an outline section counts as started */
const VIEW_CONTEXT = 0.25
const ARROW_SCROLL = 120
const PAGE_SCROLL_OVERLAP = 40
/** Below this width the sidebar covers the page (Tailwind md) */
const WIDE_SCREEN = '(min-width: 48rem)'

export default function PdfReader({ libraryItemId, title, fileId, keepProgress = true, savedEbookLocation, onClose }: ComponentProps<typeof EreaderOverlay>) {
  const { isPlayerFullscreen } = useMediaContext()
  const [savedPage] = useState(() => (keepProgress ? parseResumePage(savedEbookLocation, 'pdf') : undefined) ?? 1)
  const url = withBasePath(`/internal-api/fork/items/${encodeURIComponent(libraryItemId)}/ebook${fileId ? `/${encodeURIComponent(fileId)}` : ''}`)
  const { pdf, error } = usePdfDocument(url, savedPage)
  const doc = pdf?.doc
  const numPages = doc?.numPages ?? 0

  const [initialSettings] = useState(loadPdfSettings)
  const [renderMode, setRenderMode] = useState<RenderMode>(initialSettings.renderMode)
  const [zoom, setZoom] = useState<Zoom>(initialSettings.zoomMode === 'custom' ? { mode: 'custom', scale: 1 } : { mode: initialSettings.zoomMode })
  const [invert, setInvert] = useState(initialSettings.invert)
  const [rotation, setRotation] = useState(0)
  const [showSettings, setShowSettings] = useState(false)
  useEffect(() => {
    savePdfSettings({ renderMode, zoomMode: zoom.mode, invert })
  }, [renderMode, zoom.mode, invert])

  const view = usePdfView({ sizes: pdf?.sizes, rotation, renderMode, zoom, startPage: savedPage })
  const { viewerRef, contentRef, layout, container, page, scrollTop, goToPage, step, pan, anchorAt } = view
  usePdfProgress(libraryItemId, page, numPages, savedPage, keepProgress)

  const zoomTo = useCallback((scale: number) => setZoom({ mode: 'custom', scale }), [])
  usePdfGestures({
    viewerRef,
    contentRef,
    scale: layout?.scale,
    singlePage: renderMode === 'single',
    onZoom: zoomTo,
    onTurnPage: (direction) => pan(direction, 0),
    anchorAt
  })

  // Sidebar
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('outline')
  const searchInputRef = useRef<HTMLInputElement>(null)
  const openSearch = useCallback(() => {
    setSidebarOpen(true)
    setSidebarTab('search')
    // The input is not there until the next draw
    requestAnimationFrame(() => {
      searchInputRef.current?.focus()
      searchInputRef.current?.select()
    })
  }, [])
  const closeSidebarOnPhone = useCallback(() => {
    if (!window.matchMedia(WIDE_SCREEN).matches) setSidebarOpen(false)
  }, [])

  // Links and outline
  const goToTarget = useCallback((target: PdfTarget, context = 0) => goToPage(target.page, rotatedY(target.point, rotation), context), [goToPage, rotation])
  const goToTargetRef = useRef(goToTarget)
  goToTargetRef.current = goToTarget
  // Stays the same function when the rotation changes, so that the pages are not drawn again
  const openDestination = useCallback(
    async (dest: unknown) => {
      const target = doc && (await resolveDestination(doc, dest))
      if (target) goToTargetRef.current(target)
    },
    [doc]
  )

  const outline = usePdfOutline(doc)
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set())
  /** The item that the user selected stays active until the page changes */
  const [selectedOutline, setSelectedOutline] = useState<{ id: number; page: number } | null>(null)
  useEffect(() => {
    setExpanded(new Set(outline.items.filter((item) => item.depth === 0).map((item) => item.id)))
    setSelectedOutline(null)
  }, [outline.items])

  const selectOutlineItem = useCallback(
    async (item: OutlineItem) => {
      if (item.url) {
        window.open(item.url, '_blank', 'noopener,noreferrer')
        return
      }
      const target = outline.targets.get(item.id) ?? (doc && (await resolveDestination(doc, item.dest)))
      if (!target) return
      goToTarget(target)
      setSelectedOutline({ id: item.id, page: target.page })
      closeSidebarOnPhone()
    },
    [closeSidebarOnPhone, doc, goToTarget, outline.targets]
  )

  const currentRow = layout?.rows[rowIndexForPage(layout, page)]
  let activeOutline: number | null = null
  if (sidebarOpen && sidebarTab === 'outline' && currentRow && container) {
    const y = (scrollTop + PAGE_GAP + container.height * VIEW_CONTEXT - currentRow.top) / currentRow.height
    activeOutline =
      selectedOutline?.page === page
        ? visibleOutlineId(outline.items, expanded, selectedOutline.id)
        : activeOutlineId(outline.items, outline.targets, expanded, { page, y, rotation })
  }

  // Search
  const search = usePdfSearch(doc)
  const { results, activeId, setActiveId } = search
  const activeMatchPage = activeId === null ? null : results[activeId]?.page
  const showMatch = useCallback(
    (match: SearchMatch) => {
      setActiveId(match.id)
      goToTarget(match, VIEW_CONTEXT)
    },
    [goToTarget, setActiveId]
  )
  const selectMatch = useCallback(
    (match: SearchMatch) => {
      showMatch(match)
      closeSidebarOnPhone()
    },
    [closeSidebarOnPhone, showMatch]
  )
  const stepMatch = useCallback(
    (direction: 1 | -1) => {
      if (!results.length) return
      let next: number
      if (activeId !== null) next = (activeId + direction + results.length) % results.length
      else {
        // Start from the page in view, not from the start of the book
        const fromHere = results.findIndex((match) => match.page >= page)
        next = direction > 0 ? Math.max(0, fromHere) : ((fromHere === -1 ? results.length : fromHere) - 1 + results.length) % results.length
      }
      showMatch(results[next])
    },
    [activeId, page, results, showMatch]
  )
  const selectPage = useCallback(
    (target: number) => {
      goToPage(target)
      closeSidebarOnPhone()
    },
    [closeSidebarOnPhone, goToPage]
  )

  const zoomAction = (direction: 1 | -1) => {
    const scale = layout && nextZoomLevel(layout.scale, direction)
    return scale ? () => zoomTo(scale) : undefined
  }

  // Keyboard
  const handleKey = (event: KeyboardEvent): boolean => {
    const target = event.target instanceof HTMLElement ? event.target : null
    if (event.altKey) return false
    if (event.ctrlKey || event.metaKey) {
      if (event.shiftKey && event.key !== '+') return false
      if (event.key.toLowerCase() === 'f') openSearch()
      else if (event.key === '+' || event.key === '=') zoomAction(1)?.()
      else if (event.key === '-') zoomAction(-1)?.()
      else if (event.key === '0') setZoom({ mode: 'width' })
      else return false
      return true
    }
    if (event.key === 'Escape') {
      if (sidebarOpen) setSidebarOpen(false)
      else onClose()
      return true
    }
    if (target instanceof HTMLInputElement) return false
    if (event.key === 'Enter') {
      if (!results.length || (target?.closest('button, a') && !target.closest('[data-pdf-results]'))) return false
      stepMatch(event.shiftKey ? -1 : 1)
      return true
    }
    if (event.shiftKey) return false

    const pageScroll = (container?.height ?? 0) - PAGE_SCROLL_OVERLAP
    const actions: Record<string, () => void> = {
      ArrowLeft: () => step(-1),
      ArrowRight: () => step(1),
      ArrowUp: () => pan(-1, ARROW_SCROLL),
      ArrowDown: () => pan(1, ARROW_SCROLL),
      PageUp: () => pan(-1, pageScroll),
      PageDown: () => pan(1, pageScroll),
      Home: () => goToPage(1),
      End: () => goToPage(numPages)
    }
    if (!Object.hasOwn(actions, event.key)) return false
    actions[event.key]()
    return true
  }
  const handleKeyRef = useRef(handleKey)
  handleKeyRef.current = handleKey
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isPlayerFullscreen || isAbsModalOpen() || !handleKeyRef.current(event)) return
      event.preventDefault()
      // The audio player uses some of the same keys
      event.stopPropagation()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [isPlayerFullscreen])

  if (typeof document === 'undefined') return null

  const singleRow = renderMode === 'single' ? currentRow : undefined
  const boxes = !layout || !container ? [] : (singleRow?.pages ?? visiblePages(layout, scrollTop, container.height))
  const contentHeight = singleRow ? singleRow.height + PAGE_GAP * 2 : layout?.height

  return createPortal(
    <div
      inert={isPlayerFullscreen}
      role="dialog"
      aria-label={title}
      className="safe-px bg-bg text-foreground fixed inset-x-0 top-0 bottom-(--media-player-height) z-80 flex flex-col"
    >
      <header className="flex h-12 shrink-0 items-center gap-1 px-2">
        <PdfIconButton
          icon={sidebarOpen ? 'menu_open' : 'menu'}
          label={sidebarOpen ? PDF_STRINGS.closeSidebar : PDF_STRINGS.outline}
          onClick={() => setSidebarOpen(!sidebarOpen)}
        />
        <PdfIconButton icon="search" label={PDF_STRINGS.search} onClick={openSearch} />
        <h1 className="min-w-0 flex-1 truncate px-2 text-sm font-semibold">{title}</h1>
        <PdfIconButton icon="rotate_right" label={PDF_STRINGS.rotate} onClick={() => setRotation((rotation + 90) % 360)} />
        <PdfIconButton icon="settings" label={PDF_STRINGS.settings} onClick={() => setShowSettings(true)} />
        <PdfIconButton icon="close" label={PDF_STRINGS.close} onClick={onClose} />
      </header>

      <main className="bg-primary relative flex min-h-0 flex-1">
        {sidebarOpen && (
          <>
            <div className="absolute inset-0 z-10 bg-black/40 md:hidden" onClick={() => setSidebarOpen(false)} />
            <aside className="bg-bg border-border absolute inset-y-0 start-0 z-20 flex w-80 max-w-[85%] shrink-0 flex-col gap-2 border-e p-2 md:static">
              <div className="flex shrink-0 gap-1" role="tablist">
                {SIDEBAR_TABS.map(({ tab, label }) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={sidebarTab === tab}
                    className={mergeClasses('h-9 flex-1 rounded-md text-sm', sidebarTab === tab ? 'bg-primary' : 'opacity-70 hover:opacity-100')}
                    onClick={() => (tab === 'search' ? openSearch() : setSidebarTab(tab))}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {sidebarTab === 'outline' && (
                <PdfOutlinePanel
                  items={outline.items}
                  targets={outline.targets}
                  expanded={expanded}
                  activeId={activeOutline}
                  onExpandedChange={setExpanded}
                  onSelect={selectOutlineItem}
                />
              )}
              {sidebarTab === 'search' && (
                <PdfSearchPanel search={search} numPages={numPages} inputRef={searchInputRef} onSelect={selectMatch} onStep={stepMatch} />
              )}
              {sidebarTab === 'pages' && pdf && <PdfThumbnailPanel doc={pdf.doc} sizes={pdf.sizes} rotation={rotation} page={page} onSelect={selectPage} />}
            </aside>
          </>
        )}

        <div className="relative min-w-0 flex-1">
          {/* The browser's own pinch zoom is off, because the reader has one */}
          <div ref={viewerRef} tabIndex={-1} className="absolute inset-0 [touch-action:pan-x_pan-y] overflow-auto outline-hidden" data-pdf-viewer>
            {pdf && layout && (
              <div ref={contentRef} className="relative" style={{ width: layout.width, height: contentHeight }}>
                {boxes.map((box) => (
                  <PdfPage
                    key={box.page}
                    lib={pdf.lib}
                    doc={pdf.doc}
                    box={box}
                    scale={layout.scale}
                    rotation={rotation}
                    invert={invert}
                    matches={search.resultsByPage.get(box.page)}
                    activeMatchId={activeMatchPage === box.page ? activeId : null}
                    onOpenDestination={openDestination}
                  />
                ))}
              </div>
            )}
          </div>
          {!pdf && (
            <div className="absolute inset-0 flex items-center justify-center p-8">
              {error ? <p className="text-error text-center text-lg">{PDF_STRINGS.loadFailed}</p> : <LoadingIndicator variant="inline" />}
            </div>
          )}
        </div>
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
          onZoomOut={zoomAction(-1)}
          onZoomIn={zoomAction(1)}
          onZoomChange={setZoom}
          onRenderModeChange={setRenderMode}
        />
      )}
      <PdfSettingsModal
        isOpen={showSettings}
        renderMode={renderMode}
        zoom={zoom}
        invert={invert}
        onRenderModeChange={setRenderMode}
        onZoomChange={setZoom}
        onInvertChange={setInvert}
        onClose={() => setShowSettings(false)}
      />
    </div>,
    document.body
  )
}
