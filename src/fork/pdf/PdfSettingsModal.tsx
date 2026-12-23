'use client'

import Modal from '@/components/modals/Modal'
import ModalOuterContent from '@/components/modals/ModalOuterContent'
import ToggleButtonGroup from '@/components/ui/ToggleButtonGroup'
import ToggleSwitch from '@/components/ui/ToggleSwitch'
import type { RenderMode, Zoom } from '@/fork/pdf/layout'
import { RENDER_MODES } from '@/fork/pdf/PdfToolbar'
import { PDF_STRINGS } from '@/fork/pdf/strings'
import type { ReactNode } from 'react'

interface PdfSettingsModalProps {
  isOpen: boolean
  renderMode: RenderMode
  zoom: Zoom
  invert: boolean
  onRenderModeChange: (mode: RenderMode) => void
  onZoomChange: (zoom: Zoom) => void
  onInvertChange: (invert: boolean) => void
  onClose: () => void
}

const ZOOM_ITEMS = [
  { text: PDF_STRINGS.fitWidth, value: 'width' },
  { text: PDF_STRINGS.fitPage, value: 'page' },
  { text: PDF_STRINGS.actualSize, value: 'actual' }
]

export default function PdfSettingsModal(props: PdfSettingsModalProps) {
  const { zoom } = props
  const zoomValue = zoom.mode !== 'custom' ? zoom.mode : zoom.scale === 1 ? 'actual' : ''

  return (
    <Modal
      isOpen={props.isOpen}
      onClose={props.onClose}
      zIndexClass="z-90"
      outerContent={<ModalOuterContent>{PDF_STRINGS.settings}</ModalOuterContent>}
      className="w-[500px]"
    >
      <div className="flex max-h-[80vh] flex-col gap-4 overflow-y-auto p-4 md:p-8">
        <SettingRow label={PDF_STRINGS.layout}>
          <ToggleButtonGroup
            className="[&>button]:whitespace-nowrap"
            ariaLabel={PDF_STRINGS.layout}
            items={RENDER_MODES.map(({ mode, label }) => ({ text: label, value: mode }))}
            value={props.renderMode}
            onChange={(value) => props.onRenderModeChange(value as RenderMode)}
          />
        </SettingRow>
        <SettingRow label={PDF_STRINGS.zoom}>
          <ToggleButtonGroup
            className="[&>button]:whitespace-nowrap"
            ariaLabel={PDF_STRINGS.zoom}
            items={ZOOM_ITEMS}
            value={zoomValue}
            onChange={(value) => props.onZoomChange(value === 'actual' ? { mode: 'custom', scale: 1 } : { mode: value as 'width' | 'page' })}
          />
        </SettingRow>
        <SettingRow label={PDF_STRINGS.invertColors}>
          <ToggleSwitch ariaLabel={PDF_STRINGS.invertColors} value={props.invert} onChange={props.onInvertChange} />
        </SettingRow>
      </div>
    </Modal>
  )
}

function SettingRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <p className="w-32 shrink-0">{label}</p>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}
