'use client'

import { highlightMatches } from '@/fork/pdf/highlights'
import type { PageBox } from '@/fork/pdf/layout'
import styles from '@/fork/pdf/pdf.module.css'
import type { PdfDocumentProxy, PdfJsLib, PdfPageProxy, PdfRenderTask, PdfTextLayer, PdfViewport } from '@/fork/pdf/pdfjs'
import type { SearchMatch } from '@/fork/pdf/search'
import { memo, useEffect, useRef, useState } from 'react'

/** iOS shows a blank canvas above this many pixels */
const MAX_CANVAS_PIXELS = 16_777_216
const MAX_PIXEL_RATIO = 2

interface PdfPageProps {
  lib: PdfJsLib
  doc: PdfDocumentProxy
  box: PageBox
  scale: number
  rotation: number
  invert: boolean
  matches?: SearchMatch[]
  /** Set only on the page that has the active match */
  activeMatchId: number | null
  onOpenDestination: (dest: unknown) => void
}

/** Setting the size to zero is what releases the memory */
export function releaseCanvas(canvas: HTMLCanvasElement | null) {
  if (!canvas) return
  canvas.width = 0
  canvas.height = 0
  canvas.remove()
}

/** Draw a page on a new canvas. The canvas has more pixels than the viewport on a high density screen. */
export function drawPage(pdfPage: PdfPageProxy, viewport: PdfViewport): { canvas: HTMLCanvasElement; task: PdfRenderTask } {
  const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO, Math.sqrt(MAX_CANVAS_PIXELS / (viewport.width * viewport.height)))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.floor(viewport.width * ratio))
  canvas.height = Math.max(1, Math.floor(viewport.height * ratio))
  canvas.className = 'absolute inset-0 h-full w-full'
  return { canvas, task: pdfPage.render({ canvas, viewport, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] }) }
}

async function buildLinks(pdfPage: PdfPageProxy, viewport: PdfViewport, onOpenDestination: (dest: unknown) => void): Promise<HTMLDivElement> {
  const layer = document.createElement('div')
  layer.className = styles.linkLayer
  for (const { subtype, rect, url, dest } of await pdfPage.getAnnotations({ intent: 'display' })) {
    if (subtype !== 'Link' || (!url && !dest)) continue
    const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(rect)
    const link = document.createElement('a')
    Object.assign(link.style, {
      left: `${Math.min(x1, x2)}px`,
      top: `${Math.min(y1, y2)}px`,
      width: `${Math.abs(x2 - x1)}px`,
      height: `${Math.abs(y2 - y1)}px`
    })
    if (url) {
      link.href = url
      link.title = url
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
    } else {
      link.href = '#'
      link.addEventListener('click', (event) => {
        event.preventDefault()
        onOpenDestination(dest)
      })
    }
    layer.append(link)
  }
  return layer
}

function PdfPage({ lib, doc, box, scale, rotation, invert, matches, activeMatchId, onOpenDestination }: PdfPageProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [textDivs, setTextDivs] = useState<HTMLElement[] | null>(null)
  const { page, top, left, width, height } = box

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let cancelled = false
    let renderTask: PdfRenderTask | undefined
    let textLayer: PdfTextLayer | undefined
    let newCanvas: HTMLCanvasElement | null = null
    let linkDiv: HTMLElement | undefined
    const textDiv = document.createElement('div')

    const render = async () => {
      const pdfPage = await doc.getPage(page)
      if (cancelled) return

      const viewport = pdfPage.getViewport({ scale, rotation: (pdfPage.rotate + rotation) % 360 })
      const drawing = drawPage(pdfPage, viewport)
      newCanvas = drawing.canvas
      renderTask = drawing.task
      await renderTask.promise
      if (cancelled) return

      // The old canvas stays, stretched to the new size, until the new one is ready
      releaseCanvas(canvasRef.current)
      canvasRef.current = newCanvas
      newCanvas = null
      host.prepend(canvasRef.current)

      textDiv.className = styles.textLayer
      textDiv.style.setProperty('--total-scale-factor', String(scale))
      host.append(textDiv)
      textLayer = new lib.TextLayer({ textContentSource: pdfPage.streamTextContent(), container: textDiv, viewport })
      await textLayer.render()
      if (cancelled) return
      setTextDivs(textLayer.textDivs)

      const links = await buildLinks(pdfPage, viewport, onOpenDestination)
      if (cancelled) return
      linkDiv = links
      host.append(links)
    }

    render().catch((error) => {
      if (!cancelled) console.error(`PdfReader failed to draw page ${page}`, error)
    })

    return () => {
      cancelled = true
      renderTask?.cancel()
      textLayer?.cancel()
      releaseCanvas(newCanvas)
      textDiv.remove()
      linkDiv?.remove()
      setTextDivs(null)
    }
  }, [lib, doc, page, scale, rotation, onOpenDestination])

  useEffect(
    () => () => {
      releaseCanvas(canvasRef.current)
      canvasRef.current = null
    },
    []
  )

  useEffect(() => {
    if (textDivs && matches) return highlightMatches(textDivs, matches, activeMatchId)
  }, [textDivs, matches, activeMatchId])

  return (
    <div
      ref={hostRef}
      dir="ltr"
      data-page={page}
      className="absolute bg-white shadow-md"
      style={{ top, left, width, height, filter: invert ? 'invert(1) hue-rotate(180deg)' : undefined }}
    />
  )
}

/** The layout makes new boxes each time, so compare the values */
function sameBox(a: PageBox, b: PageBox): boolean {
  return a.page === b.page && a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height
}

export default memo(PdfPage, (previous, next) => {
  return (Object.keys(next) as (keyof PdfPageProps)[]).every((key) => (key === 'box' ? sameBox(previous.box, next.box) : previous[key] === next[key]))
})
