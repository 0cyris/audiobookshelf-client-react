'use client'

import PdfIconButton from '@/fork/pdf/PdfIconButton'
import type { SearchMatch } from '@/fork/pdf/search'
import { PDF_STRINGS } from '@/fork/pdf/strings'
import type { PdfSearch } from '@/fork/pdf/usePdfSearch'
import { mergeClasses } from '@/lib/merge-classes'
import { memo, useEffect, useRef, useState, type RefObject } from 'react'

/** More rows make the list slow. "Next match" still goes through all matches. */
const MAX_ROWS = 500

interface PdfSearchPanelProps {
  search: PdfSearch
  numPages: number
  inputRef: RefObject<HTMLInputElement | null>
  onSelect: (match: SearchMatch) => void
  onStep: (direction: 1 | -1) => void
}

function PdfSearchPanel({ search, numPages, inputRef, onSelect, onStep }: PdfSearchPanelProps) {
  const { query, results, progress, activeId } = search
  const [draft, setDraft] = useState(query)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    listRef.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [activeId])

  const submit = (direction: 1 | -1) => {
    if (query && draft.trim() === query) onStep(direction)
    else search.run(draft)
  }
  const status = !query ? '' : progress !== null ? PDF_STRINGS.searching(progress, numPages) : PDF_STRINGS.results(results.length)

  return (
    <>
      <div className="border-border flex h-9 shrink-0 items-center rounded-md border">
        <input
          ref={inputRef}
          value={draft}
          type="text"
          enterKeyHint="search"
          aria-label={PDF_STRINGS.search}
          placeholder={PDF_STRINGS.search}
          className="min-w-0 flex-1 bg-transparent px-2 text-sm outline-hidden"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) submit(event.shiftKey ? -1 : 1)
          }}
        />
        {draft && (
          <PdfIconButton
            icon="close"
            label={PDF_STRINGS.clearSearch}
            className="text-lg"
            onClick={() => {
              setDraft('')
              search.run('')
              inputRef.current?.focus()
            }}
          />
        )}
      </div>
      <div className="flex h-9 shrink-0 items-center text-xs opacity-80">
        <p className="min-w-0 flex-1 truncate" role="status">
          {status}
        </p>
        {results.length > 0 && (
          <>
            <PdfIconButton icon="keyboard_arrow_up" label={PDF_STRINGS.previousMatch} onClick={() => onStep(-1)} />
            <PdfIconButton icon="keyboard_arrow_down" label={PDF_STRINGS.nextMatch} onClick={() => onStep(1)} />
          </>
        )}
      </div>
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto" data-pdf-results>
        {results.slice(0, MAX_ROWS).map((match) => (
          <button
            key={match.id}
            type="button"
            className={mergeClasses('hover:bg-bg-hover w-full rounded-md px-2 py-1.5 text-start', match.id === activeId && 'bg-yellow-400/20')}
            aria-current={match.id === activeId || undefined}
            onClick={() => onSelect(match)}
          >
            <span className="block text-xs opacity-60">{PDF_STRINGS.pageNumber(match.page)}</span>
            <span dir="auto" className="block text-sm">
              {match.excerpt}
            </span>
          </button>
        ))}
      </div>
    </>
  )
}

export default memo(PdfSearchPanel)
