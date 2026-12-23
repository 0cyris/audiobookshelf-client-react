'use client'

import type { RenderMode, Zoom } from '@/fork/pdf/layout'
import PdfIconButton from '@/fork/pdf/PdfIconButton'
import { PDF_STRINGS } from '@/fork/pdf/strings'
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

export const RENDER_MODES: { mode: RenderMode; icon: string; label: string }[] = [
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
      <PdfIconButton icon="keyboard_arrow_up" label={PDF_STRINGS.previousPage} onClick={props.onPrevious} />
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
      <PdfIconButton icon="keyboard_arrow_down" label={PDF_STRINGS.nextPage} onClick={props.onNext} />
      <Divider />
      <PdfIconButton icon="zoom_out" label={PDF_STRINGS.zoomOut} onClick={props.onZoomOut} />
      <button
        type="button"
        className="hidden w-12 text-xs tabular-nums opacity-80 hover:opacity-100 sm:block"
        title={PDF_STRINGS.actualSize}
        aria-label={PDF_STRINGS.actualSize}
        onClick={() => onZoomChange({ mode: 'custom', scale: 1 })}
      >
        {`${Math.round(scale * 100)}%`}
      </button>
      <PdfIconButton icon="zoom_in" label={PDF_STRINGS.zoomIn} onClick={props.onZoomIn} />
      <PdfIconButton icon="fit_width" label={PDF_STRINGS.fitWidth} pressed={zoomMode === 'width'} onClick={() => onZoomChange({ mode: 'width' })} />
      {/* On a phone these are only in the settings window */}
      <div className="hidden shrink-0 items-center gap-0.5 sm:flex">
        <PdfIconButton icon="fit_screen" label={PDF_STRINGS.fitPage} pressed={zoomMode === 'page'} onClick={() => onZoomChange({ mode: 'page' })} />
        <Divider />
        {RENDER_MODES.map(({ mode, icon, label }) => (
          <PdfIconButton key={mode} icon={icon} label={label} pressed={renderMode === mode} onClick={() => onRenderModeChange(mode)} />
        ))}
      </div>
    </footer>
  )
}

function Divider() {
  return <div className="bg-border mx-1 h-6 w-px shrink-0" />
}
