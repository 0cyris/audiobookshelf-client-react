import type { RenderMode, Zoom } from '@/fork/pdf/layout'

export interface PdfSettings {
  renderMode: RenderMode
  zoomMode: Zoom['mode']
  invert: boolean
}

export const DEFAULT_PDF_SETTINGS: PdfSettings = { renderMode: 'scroll', zoomMode: 'width', invert: false }

/** Not `ereaderSettings`: upstream owns that key. */
const STORAGE_KEY = 'forkPdfSettings'
const RENDER_MODES: unknown[] = ['scroll', 'single', 'spread']
const ZOOM_MODES: unknown[] = ['width', 'page', 'custom']

export function loadPdfSettings(): PdfSettings {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<PdfSettings>
    return {
      renderMode: RENDER_MODES.includes(stored.renderMode) ? stored.renderMode! : DEFAULT_PDF_SETTINGS.renderMode,
      zoomMode: ZOOM_MODES.includes(stored.zoomMode) ? stored.zoomMode! : DEFAULT_PDF_SETTINGS.zoomMode,
      invert: stored.invert === true
    }
  } catch {
    return DEFAULT_PDF_SETTINGS
  }
}

export function savePdfSettings(settings: PdfSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch (error) {
    console.error('Failed to save PDF settings', error)
  }
}
