'use client'

import { adjacentPage, computeLayout, PAGE_GAP, pageAtScroll, rowIndexForPage, type PdfLayout, type RenderMode, type Size, type Zoom } from '@/fork/pdf/layout'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

const RESIZE_DELAY_MS = 100

/** A point in the document, and where that point must be in the view. It stays there when the layout changes. */
interface Anchor {
  page: number
  /** Position in the page row, 0 (top) to 1 (bottom) */
  fraction: number
  /** Distance from the top of the view */
  offset: number
  /** Position in the content width, 0 to 1, and its distance from the left of the view. Null keeps the center. */
  x: { fraction: number; offset: number } | null
}

interface PdfViewOptions {
  sizes: Size[] | undefined
  rotation: number
  renderMode: RenderMode
  zoom: Zoom
  startPage: number
}

export function usePdfView({ sizes, rotation, renderMode, zoom, startPage }: PdfViewOptions) {
  const [page, setPage] = useState(startPage)
  const [scrollTop, setScrollTop] = useState(0)
  const [container, setContainer] = useState<Size | null>(null)
  /** A new value moves the view to the anchor */
  const [jump, setJump] = useState(0)
  const viewerRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const anchorRef = useRef<Anchor>({ page: startPage, fraction: 0, offset: PAGE_GAP, x: null })
  const centerXRef = useRef(0.5)
  /** The scroll position that the reader itself set. It keeps `page` at the requested page. */
  const ownScrollTopRef = useRef<number | null>(null)

  useLayoutEffect(() => {
    const viewer = viewerRef.current
    if (!viewer) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const measure = () => {
      setContainer((previous) => {
        const next = { width: viewer.clientWidth, height: viewer.clientHeight }
        return previous?.width === next.width && previous.height === next.height ? previous : next
      })
    }
    measure()
    const observer = new ResizeObserver(() => {
      clearTimeout(timer)
      timer = setTimeout(measure, RESIZE_DELAY_MS)
    })
    observer.observe(viewer)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [])

  const layout = useMemo(
    () => (sizes && container?.width ? computeLayout({ sizes, rotation, renderMode, zoom, container }) : null),
    [sizes, container, renderMode, zoom, rotation]
  )
  const layoutRef = useRef<PdfLayout | null>(null)
  layoutRef.current = layout

  useLayoutEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || !layout) return
    // Left over from a zoom gesture
    contentRef.current?.style.removeProperty('transform')

    const { page: anchorPage, fraction, offset, x } = anchorRef.current
    const row = layout.rows[rowIndexForPage(layout, anchorPage)]
    viewer.scrollTop = row.top + fraction * row.height - offset
    viewer.scrollLeft = x ? x.fraction * layout.width - x.offset : centerXRef.current * layout.width - viewer.clientWidth / 2
    anchorRef.current.x = null
    ownScrollTopRef.current = viewer.scrollTop
    centerXRef.current = (viewer.scrollLeft + viewer.clientWidth / 2) / Math.max(layout.width, viewer.clientWidth)
    setScrollTop(viewer.scrollTop)
  }, [layout, jump])

  /**
   * @param y position on the page, 0 (top) to 1 (bottom)
   * @param context the part of the view to leave above that position, 0 to 1
   */
  const goToPage = useCallback((target: number, y = 0, context = 0) => {
    const current = layoutRef.current
    const viewer = viewerRef.current
    if (!current || !viewer) return
    const last = current.rows[current.rows.length - 1].pages.at(-1)!.page
    const next = Math.max(1, Math.min(last, target))
    const row = current.rows[rowIndexForPage(current, next)]
    const box = row.pages.find((candidate) => candidate.page === next)!
    anchorRef.current = { page: next, fraction: (y * box.height) / row.height, offset: PAGE_GAP + context * viewer.clientHeight, x: null }
    setPage(next)
    setJump((value) => value + 1)
  }, [])

  const step = useCallback(
    (direction: 1 | -1, y = 0) => {
      const target = layoutRef.current && adjacentPage(layoutRef.current, page, direction)
      if (target) goToPage(target, y)
    },
    [goToPage, page]
  )

  /** Scroll. In single page mode, go to the next page at the end of this one. */
  const pan = useCallback(
    (direction: 1 | -1, amount: number) => {
      const viewer = viewerRef.current
      if (!viewer) return
      if (renderMode === 'single' && isAtEdge(viewer, direction)) step(direction, direction > 0 ? 0 : 1)
      else viewer.scrollTop += direction * amount
    },
    [renderMode, step]
  )

  /** Keep the point at (x, y) in the view at the same place for the next layout */
  const anchorAt = useCallback(
    (x: number, y: number) => {
      const viewer = viewerRef.current
      const current = layoutRef.current
      if (!viewer || !current) return
      const top = viewer.scrollTop + y
      const anchorPage = renderMode === 'single' ? page : pageAtScroll(current, top, 0)
      const row = current.rows[rowIndexForPage(current, anchorPage)]
      anchorRef.current = {
        page: anchorPage,
        fraction: (top - row.top) / row.height,
        offset: y,
        x: { fraction: (viewer.scrollLeft + x) / current.width, offset: x }
      }
    },
    [page, renderMode]
  )

  const handleScroll = useCallback(() => {
    const viewer = viewerRef.current
    const current = layoutRef.current
    if (!viewer || !current) return
    const top = viewer.scrollTop
    centerXRef.current = (viewer.scrollLeft + viewer.clientWidth / 2) / current.width
    setScrollTop(top)
    if (ownScrollTopRef.current !== null && Math.abs(top - ownScrollTopRef.current) < 2) return
    ownScrollTopRef.current = null

    const nextPage = renderMode === 'single' ? page : pageAtScroll(current, top, viewer.clientHeight)
    const row = current.rows[rowIndexForPage(current, nextPage)]
    // The fraction is negative when the end of the previous page is still at the top
    anchorRef.current = { page: nextPage, fraction: (top + PAGE_GAP - row.top) / row.height, offset: PAGE_GAP, x: null }
    setPage(nextPage)
  }, [page, renderMode])

  useEffect(() => {
    const viewer = viewerRef.current
    viewer?.addEventListener('scroll', handleScroll, { passive: true })
    return () => viewer?.removeEventListener('scroll', handleScroll)
  }, [handleScroll])

  return { viewerRef, contentRef, layout, container, page, scrollTop, goToPage, step, pan, anchorAt }
}

export function isAtEdge(viewer: HTMLElement, direction: 1 | -1): boolean {
  return direction > 0 ? viewer.scrollTop >= viewer.scrollHeight - viewer.clientHeight - 1 : viewer.scrollTop <= 0
}
