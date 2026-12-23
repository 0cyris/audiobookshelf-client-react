'use client'

import { visibleOutlineItems, type OutlineItem } from '@/fork/pdf/outline'
import type { PdfTarget } from '@/fork/pdf/destinations'
import PdfIconButton from '@/fork/pdf/PdfIconButton'
import { PDF_STRINGS } from '@/fork/pdf/strings'
import { mergeClasses } from '@/lib/merge-classes'
import { memo } from 'react'

interface PdfOutlinePanelProps {
  items: OutlineItem[]
  targets: ReadonlyMap<number, PdfTarget>
  expanded: ReadonlySet<number>
  activeId: number | null
  onExpandedChange: (expanded: ReadonlySet<number>) => void
  onSelect: (item: OutlineItem) => void
}

function PdfOutlinePanel({ items, targets, expanded, activeId, onExpandedChange, onSelect }: PdfOutlinePanelProps) {
  if (!items.length) return <p className="py-4 text-center text-sm opacity-70">{PDF_STRINGS.noOutline}</p>

  const toggle = (id: number) => {
    const next = new Set(expanded)
    if (!next.delete(id)) next.add(id)
    onExpandedChange(next)
  }

  return (
    <>
      {items.some((item) => item.hasChildren) && (
        <div className="flex shrink-0 justify-end">
          <PdfIconButton icon="unfold_more" label={PDF_STRINGS.expandAll} onClick={() => onExpandedChange(new Set(items.map((item) => item.id)))} />
          <PdfIconButton icon="unfold_less" label={PDF_STRINGS.collapseAll} onClick={() => onExpandedChange(new Set())} />
        </div>
      )}
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {visibleOutlineItems(items, expanded).map((item) => (
          <li
            key={item.id}
            className={mergeClasses('flex items-center rounded-md', item.id === activeId && 'bg-yellow-400/20')}
            style={{ paddingInlineStart: item.depth * 12 }}
            aria-current={item.id === activeId || undefined}
          >
            {item.hasChildren ? (
              <button
                type="button"
                className="material-symbols w-6 shrink-0 text-lg opacity-70 hover:opacity-100"
                aria-label={expanded.has(item.id) ? PDF_STRINGS.collapse : PDF_STRINGS.expand}
                aria-expanded={expanded.has(item.id)}
                onClick={() => toggle(item.id)}
              >
                {expanded.has(item.id) ? 'expand_more' : 'chevron_right'}
              </button>
            ) : (
              <span className="w-6 shrink-0" />
            )}
            <button type="button" dir="auto" className="min-w-0 flex-1 py-1 text-start text-sm opacity-90 hover:opacity-100" onClick={() => onSelect(item)}>
              <span className="line-clamp-2">{item.title}</span>
            </button>
            <span className="shrink-0 px-1 text-xs tabular-nums opacity-60">{targets.get(item.id)?.page}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

export default memo(PdfOutlinePanel)
