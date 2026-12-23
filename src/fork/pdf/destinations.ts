import type { PdfDocumentProxy, PdfPageProxy } from '@/fork/pdf/pdfjs'

/** A position on a page before the reader's own rotation, from the top left. 0 to 1 on each axis. */
export interface PagePoint {
  x: number
  y: number
}

export interface PdfTarget {
  page: number
  /** Not set when the destination is the full page */
  point?: PagePoint
}

export function toPagePoint(pdfPage: PdfPageProxy, x: number, y: number): PagePoint {
  const viewport = pdfPage.getViewport({ scale: 1 })
  const [left, top] = viewport.convertToViewportPoint(x, y)
  const clamp = (value: number) => Math.max(0, Math.min(1, value))
  return { x: clamp(left / viewport.width), y: clamp(top / viewport.height) }
}

/** How far down the page a point is (0 to 1) after a clockwise rotation */
export function rotatedY(point: PagePoint | undefined, rotation: number): number {
  if (!point) return 0
  switch (rotation) {
    case 90:
      return point.x
    case 180:
      return 1 - point.y
    case 270:
      return 1 - point.x
    default:
      return point.y
  }
}

/** The x and y in an explicit destination: [page, { name }, ...arguments] */
export function destinationCoordinates(explicit: unknown[]): { x: number; y: number } | null {
  const name = (explicit[1] as { name?: string } | undefined)?.name
  let x: unknown
  let y: unknown
  if (name === 'XYZ') [x, y] = [explicit[2], explicit[3]]
  else if (name === 'FitH' || name === 'FitBH') y = explicit[2]
  else if (name === 'FitR') [x, y] = [explicit[2], explicit[5]]
  return typeof y === 'number' ? { x: typeof x === 'number' ? x : 0, y } : null
}

/** Find the page and position of a link or outline destination. Returns null for a broken destination. */
export async function resolveDestination(doc: PdfDocumentProxy, dest: unknown): Promise<PdfTarget | null> {
  try {
    const explicit = typeof dest === 'string' ? await doc.getDestination(dest) : dest
    if (!Array.isArray(explicit) || !explicit.length) return null
    const page = (typeof explicit[0] === 'number' ? explicit[0] : await doc.getPageIndex(explicit[0])) + 1
    const coordinates = destinationCoordinates(explicit)
    return { page, point: coordinates ? toPagePoint(await doc.getPage(page), coordinates.x, coordinates.y) : undefined }
  } catch {
    return null
  }
}
