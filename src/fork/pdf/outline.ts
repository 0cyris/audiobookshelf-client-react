import { rotatedY, type PdfTarget } from '@/fork/pdf/destinations'
import type { PdfOutlineNode } from '@/fork/pdf/pdfjs'

export interface OutlineItem {
  id: number
  title: string
  depth: number
  parentId: number | null
  hasChildren: boolean
  dest: unknown
  url?: string | null
}

/** Make a flat list in reading order. `parentId` keeps the tree. */
export function flattenOutline(nodes: PdfOutlineNode[]): OutlineItem[] {
  const items: OutlineItem[] = []
  const walk = (children: PdfOutlineNode[], depth: number, parentId: number | null) => {
    for (const node of children) {
      const id = items.length
      const title = (node.title ?? '').replace(/\s+/g, ' ').trim() || '\u2014'
      items.push({ id, title, depth, parentId, hasChildren: node.items.length > 0, dest: node.dest, url: node.url })
      walk(node.items, depth + 1, id)
    }
  }
  walk(nodes, 0, null)
  return items
}

/** Items whose parents are all expanded */
export function visibleOutlineItems(items: OutlineItem[], expanded: ReadonlySet<number>): OutlineItem[] {
  const visible = new Set<number>()
  return items.filter((item) => {
    const show = item.parentId === null || (visible.has(item.parentId) && expanded.has(item.parentId))
    if (show) visible.add(item.id)
    return show
  })
}

/**
 * The last item that starts at or above the current position. If that item is in a collapsed
 * section, return the section.
 */
export function activeOutlineId(
  items: OutlineItem[],
  targets: ReadonlyMap<number, PdfTarget>,
  expanded: ReadonlySet<number>,
  current: { page: number; y: number; rotation: number }
): number | null {
  let best: { item: OutlineItem; page: number; y: number } | null = null
  for (const item of items) {
    const target = targets.get(item.id)
    if (!target) continue
    const y = rotatedY(target.point, current.rotation)
    if (target.page > current.page || (target.page === current.page && y > current.y)) continue
    if (!best || target.page > best.page || (target.page === best.page && y >= best.y)) best = { item, page: target.page, y }
  }
  return best && visibleOutlineId(items, expanded, best.item.id)
}

/** The item, or its topmost collapsed parent */
export function visibleOutlineId(items: OutlineItem[], expanded: ReadonlySet<number>, id: number): number {
  let visible = id
  for (let parentId = items[id].parentId; parentId !== null; parentId = items[parentId].parentId) {
    if (!expanded.has(parentId)) visible = parentId
  }
  return visible
}
