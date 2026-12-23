'use client'

import type { PageBox } from '@/fork/pdf/layout'
import styles from '@/fork/pdf/pdf.module.css'
import type { PdfDocumentProxy, PdfJsLib, PdfRenderTask, PdfTextLayer } from '@/fork/pdf/pdfjs'
import { memo, useEffect, useRef } from 'react'

/** iOS shows a blank canvas above this many pixels */
const MAX_CANVAS_PIXELS = 16_777_216
const MAX_PIXEL_RATIO = 2

interface PdfPageProps {
  lib: PdfJsLib
  doc: PdfDocumentProxy
  box: PageBox
  scale: number
  rotation: number
}

function PdfPage({ lib, doc, box, scale, rotation }: PdfPageProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const { page, top, left, width, height } = box

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let cancelled = false
    let renderTask: PdfRenderTask | undefined
    let textLayer: PdfTextLayer | undefined
    const canvas = document.createElement('canvas')
    const textDiv = document.createElement('div')

    const render = async () => {
      const pdfPage = await doc.getPage(page)
      if (cancelled) return

      const viewport = pdfPage.getViewport({ scale, rotation: (pdfPage.rotate + rotation) % 360 })
      const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO, Math.sqrt(MAX_CANVAS_PIXELS / (viewport.width * viewport.height)))
      canvas.width = Math.floor(viewport.width * ratio)
      canvas.height = Math.floor(viewport.height * ratio)
      canvas.className = 'absolute inset-0 h-full w-full'
      host.append(canvas)
      renderTask = pdfPage.render({ canvas, viewport, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] })
      await renderTask.promise
      if (cancelled) return

      textDiv.className = styles.textLayer
      textDiv.style.setProperty('--total-scale-factor', String(scale))
      host.append(textDiv)
      textLayer = new lib.TextLayer({ textContentSource: pdfPage.streamTextContent(), container: textDiv, viewport })
      await textLayer.render()
    }

    render().catch((error) => {
      if (!cancelled) console.error(`PdfReader failed to draw page ${page}`, error)
    })

    return () => {
      cancelled = true
      renderTask?.cancel()
      textLayer?.cancel()
      // Setting the size to zero is what releases the memory
      canvas.width = 0
      canvas.height = 0
      canvas.remove()
      textDiv.remove()
    }
  }, [lib, doc, page, scale, rotation])

  return <div ref={hostRef} dir="ltr" data-page={page} className="absolute bg-white shadow-md" style={{ top, left, width, height }} />
}

export default memo(PdfPage, (a, b) => {
  return (
    a.lib === b.lib &&
    a.doc === b.doc &&
    a.scale === b.scale &&
    a.rotation === b.rotation &&
    a.box.page === b.box.page &&
    a.box.top === b.box.top &&
    a.box.left === b.box.left &&
    a.box.width === b.box.width &&
    a.box.height === b.box.height
  )
})
