export type RenderMode = 'scroll' | 'single' | 'spread'
export type Zoom = { mode: 'width' | 'page' } | { mode: 'custom'; scale: number }

export interface Size {
  width: number
  height: number
}

export interface PageBox extends Size {
  page: number
  top: number
  left: number
}

export interface PageRow {
  top: number
  height: number
  pages: PageBox[]
}

export interface PdfLayout extends Size {
  scale: number
  rows: PageRow[]
}

export interface LayoutOptions {
  /** Page sizes at scale 1, before the reader's own rotation */
  sizes: Size[]
  rotation: number
  renderMode: RenderMode
  zoom: Zoom
  container: Size
}

export const PAGE_GAP = 12
export const ZOOM_LEVELS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6]
export const MIN_ZOOM = ZOOM_LEVELS[0]
export const MAX_ZOOM = ZOOM_LEVELS[ZOOM_LEVELS.length - 1]
const MIN_FIT_SCALE = 0.1
const RENDER_BUFFER_ROWS = 1

export function rotateSize(size: Size, rotation: number): Size {
  return rotation % 180 === 0 ? size : { width: size.height, height: size.width }
}

/** Scale for the zoom mode. The fit modes use the largest page, so the scale is the same for all pages. */
export function computeScale({ sizes, rotation, renderMode, zoom, container }: LayoutOptions): number {
  if (zoom.mode === 'custom') return zoom.scale

  let maxWidth = 1
  let maxHeight = 1
  for (const size of sizes) {
    const { width, height } = rotateSize(size, rotation)
    maxWidth = Math.max(maxWidth, width)
    maxHeight = Math.max(maxHeight, height)
  }
  const perRow = renderMode === 'spread' ? 2 : 1
  const widthScale = (container.width - PAGE_GAP * (perRow + 1)) / (maxWidth * perRow)
  const heightScale = (container.height - PAGE_GAP * 2) / maxHeight
  return Math.max(MIN_FIT_SCALE, zoom.mode === 'page' ? Math.min(widthScale, heightScale) : widthScale)
}

/** Page numbers in each row. Two page mode pairs like a book: 1, 2-3, 4-5. */
function groupPages(count: number, renderMode: RenderMode): number[][] {
  const groups: number[][] = []
  for (let page = 1; page <= count;) {
    const group = renderMode === 'spread' && page > 1 && page < count ? [page, page + 1] : [page]
    groups.push(group)
    page += group.length
  }
  return groups
}

/** Position every page, so that the scroll height is correct before any page is drawn. */
export function computeLayout(options: LayoutOptions): PdfLayout {
  const { sizes, rotation, renderMode, container } = options
  const scale = computeScale(options)
  const rows: PageRow[] = []
  let top = PAGE_GAP
  let widest = 0

  for (const group of groupPages(sizes.length, renderMode)) {
    const pages: PageBox[] = []
    let left = 0
    let height = 0
    for (const page of group) {
      const size = rotateSize(sizes[page - 1], rotation)
      const box = { page, top, left, width: Math.floor(size.width * scale), height: Math.floor(size.height * scale) }
      pages.push(box)
      left += box.width + PAGE_GAP
      height = Math.max(height, box.height)
    }
    rows.push({ top, height, pages })
    widest = Math.max(widest, left - PAGE_GAP)
    // Single page mode shows one row at a time, so every row starts at the top
    if (renderMode !== 'single') top += height + PAGE_GAP
  }

  // Center each row in the same width, so pages of different sizes do not move sideways
  const width = Math.max(widest + PAGE_GAP * 2, container.width)
  for (const row of rows) {
    const last = row.pages[row.pages.length - 1]
    const offset = Math.floor((width - (last.left + last.width)) / 2)
    for (const box of row.pages) box.left += offset
  }

  return { scale, width, height: top, rows }
}

export function rowIndexForPage(layout: PdfLayout, page: number): number {
  const index = layout.rows.findIndex((row) => row.pages.some((box) => box.page === page))
  return Math.max(0, index)
}

/** The first page of the row in the middle of the view */
export function pageAtScroll(layout: PdfLayout, scrollTop: number, viewHeight: number): number {
  const midpoint = scrollTop + viewHeight / 2
  let current = layout.rows[0]
  for (const row of layout.rows) {
    if (row.top > midpoint) break
    current = row
  }
  return current?.pages[0].page ?? 1
}

/** The page to go to for "next" (1) and "previous" (-1). Two page mode moves one pair at a time. */
export function adjacentPage(layout: PdfLayout, page: number, direction: 1 | -1): number | null {
  return layout.rows[rowIndexForPage(layout, page) + direction]?.pages[0].page ?? null
}

/** Pages in view plus one row on each side. Only these pages have a canvas. */
export function visiblePages(layout: PdfLayout, scrollTop: number, viewHeight: number): PageBox[] {
  const { rows } = layout
  let first = rows.findIndex((row) => row.top + row.height >= scrollTop)
  if (first === -1) first = rows.length - 1
  let last = first
  while (last + 1 < rows.length && rows[last + 1].top <= scrollTop + viewHeight) last++
  return rows.slice(Math.max(0, first - RENDER_BUFFER_ROWS), last + 1 + RENDER_BUFFER_ROWS).flatMap((row) => row.pages)
}

export function nextZoomLevel(scale: number, direction: 1 | -1): number | null {
  if (direction > 0) return ZOOM_LEVELS.find((level) => level > scale + 0.001) ?? null
  return ZOOM_LEVELS.findLast((level) => level < scale - 0.001) ?? null
}
