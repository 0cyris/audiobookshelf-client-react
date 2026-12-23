'use client'

import type { RenderMode, Zoom } from '@/fork/pdf/layout'
import { PDF_STRINGS } from '@/fork/pdf/strings'
import { mergeClasses } from '@/lib/merge-classes'
import { useEffect, useState } from 'react'

interface PdfToolbarProps {
  page: number
  numPages: number
  scale: number
  zoomMode: Zoom['mode']
  renderMode: RenderMode
  onGoToPage: (page: number) => void
  /** An action is undefined when it is not possible */
  onPrevious?: () => void
  onNext?: () => void
  onZoomOut?: () => void
  onZoomIn?: () => void
  onZoomChange: (zoom: Zoom) => void
  onRenderModeChange: (mode: RenderMode) => void
}

const RENDER_MODES: { mode: RenderMode; icon: string; label: string }[] = [
  { mode: 'scroll', icon: 'view_day', label: PDF_STRINGS.layoutScroll },
  { mode: 'single', icon: 'crop_portrait', label: PDF_STRINGS.layoutSingle },
  { mode: 'spread', icon: 'menu_book', label: PDF_STRINGS.layoutSpread }
]

export default function PdfToolbar(props: PdfToolbarProps) {
  const { page, numPages, scale, zoomMode, renderMode, onGoToPage, onZoomChange, onRenderModeChange } = props
  const [pageInput, setPageInput] = useState(String(page))

  useEffect(() => setPageInput(String(page)), [page])

  const commitPage = () => {
    const target = parseInt(pageInput, 10)
    if (Number.isNaN(target) || target === page) {
      setPageInput(String(page))
      return
    }
    const clamped = Math.max(1, Math.min(numPages, target))
    setPageInput(String(clamped))
    onGoToPage(clamped)
  }

  return (
    <footer className="flex h-12 shrink-0 items-center justify-center gap-0.5 overflow-x-auto px-1">
      <ToolButton icon="keyboard_arrow_up" label={PDF_STRINGS.previousPage} onClick={props.onPrevious} />
      <input
        value={pageInput}
        inputMode="numeric"
        aria-label={PDF_STRINGS.page}
        className="bg-primary border-border h-7 w-12 rounded-sm border text-center text-sm"
        onChange={(event) => setPageInput(event.target.value)}
        onFocus={(event) => event.target.select()}
        onBlur={commitPage}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
      />
      <span className="px-1 text-sm whitespace-nowrap tabular-nums opacity-80">{`/ ${numPages}`}</span>
      <ToolButton icon="keyboard_arrow_down" label={PDF_STRINGS.nextPage} onClick={props.onNext} />
      <Divider />
      <ToolButton icon="zoom_out" label={PDF_STRINGS.zoomOut} onClick={props.onZoomOut} />
      <button
        type="button"
        className="hidden w-12 text-xs tabular-nums opacity-80 hover:opacity-100 sm:block"
        title={PDF_STRINGS.actualSize}
        aria-label={PDF_STRINGS.actualSize}
        onClick={() => onZoomChange({ mode: 'custom', scale: 1 })}
      >
        {`${Math.round(scale * 100)}%`}
      </button>
      <ToolButton icon="zoom_in" label={PDF_STRINGS.zoomIn} onClick={props.onZoomIn} />
      <ToolButton icon="fit_width" label={PDF_STRINGS.fitWidth} pressed={zoomMode === 'width'} onClick={() => onZoomChange({ mode: 'width' })} />
      <ToolButton icon="fit_screen" label={PDF_STRINGS.fitPage} pressed={zoomMode === 'page'} onClick={() => onZoomChange({ mode: 'page' })} />
      <Divider />
      {RENDER_MODES.map(({ mode, icon, label }) => (
        <ToolButton key={mode} icon={icon} label={label} pressed={renderMode === mode} onClick={() => onRenderModeChange(mode)} />
      ))}
    </footer>
  )
}

function Divider() {
  return <div className="bg-border mx-1 h-6 w-px shrink-0" />
}

function ToolButton({ icon, label, pressed, onClick }: { icon: string; label: string; pressed?: boolean; onClick?: () => void }) {
  return (
    <button
      type="button"
      className={mergeClasses('material-symbols h-9 w-9 shrink-0 text-2xl opacity-80 hover:opacity-100 disabled:opacity-30', pressed && 'text-yellow-400')}
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      disabled={!onClick}
      onClick={onClick}
    >
      {icon}
    </button>
  )
}
