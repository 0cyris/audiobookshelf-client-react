'use client'

import { MAX_ZOOM, MIN_ZOOM } from '@/fork/pdf/layout'
import { isAtEdge } from '@/fork/pdf/usePdfView'
import { useEffect, useRef, type RefObject } from 'react'

/** Wheel distance that turns the page in single page mode */
const WHEEL_TURN_DISTANCE = 60
const WHEEL_RESET_MS = 400
/** A trackpad continues to send events after a flick. Without a pause it skips pages. */
const WHEEL_PAUSE_MS = 350
const WHEEL_ZOOM_SPEED = 0.005
const WHEEL_ZOOM_END_MS = 150

interface GestureOptions {
  viewerRef: RefObject<HTMLElement | null>
  contentRef: RefObject<HTMLElement | null>
  scale: number | undefined
  singlePage: boolean
  onZoom: (scale: number) => void
  onTurnPage: (direction: 1 | -1) => void
  anchorAt: (x: number, y: number) => void
}

interface ZoomGesture {
  x: number
  y: number
  scrollTop: number
  scrollLeft: number
  startScale: number
  scale: number
}

function wheelPixels(event: WheelEvent, pageHeight: number): number {
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) return event.deltaY * 16
  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) return event.deltaY * pageHeight
  return event.deltaY
}

function touchDistance([a, b]: TouchList): number {
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
}

/** Pinch zoom, Ctrl + wheel zoom, and wheel page turn in single page mode */
export function usePdfGestures(options: GestureOptions): void {
  const optionsRef = useRef(options)
  optionsRef.current = options
  const { viewerRef } = options

  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer) return

    // Zoom: scale the content during the gesture, and draw the pages again only at the end
    let gesture: ZoomGesture | null = null
    let zoomEndTimer: ReturnType<typeof setTimeout> | undefined
    const startZoom = (clientX: number, clientY: number) => {
      const { scale } = optionsRef.current
      if (!scale) return
      const bounds = viewer.getBoundingClientRect()
      const { scrollTop, scrollLeft } = viewer
      gesture = { x: clientX - bounds.left, y: clientY - bounds.top, scrollTop, scrollLeft, startScale: scale, scale }
    }
    const updateZoom = (scale: number) => {
      const content = optionsRef.current.contentRef.current
      if (!gesture || !content) return
      gesture.scale = Math.max(Math.min(MIN_ZOOM, gesture.startScale), Math.min(MAX_ZOOM, scale))
      content.style.transformOrigin = `${gesture.scrollLeft + gesture.x}px ${gesture.scrollTop + gesture.y}px`
      content.style.transform = `scale(${gesture.scale / gesture.startScale})`
    }
    const endZoom = () => {
      clearTimeout(zoomEndTimer)
      if (!gesture) return
      const { x, y, scrollTop, scrollLeft, startScale, scale } = gesture
      gesture = null
      if (Math.abs(scale - startScale) < 0.005) {
        optionsRef.current.contentRef.current?.style.removeProperty('transform')
        return
      }
      // The browser can move the view while the scaled content is smaller
      viewer.scrollTop = scrollTop
      viewer.scrollLeft = scrollLeft
      optionsRef.current.anchorAt(x, y)
      optionsRef.current.onZoom(scale)
    }

    let pinchStartDistance = 0
    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 2) return
      const [a, b] = event.touches
      pinchStartDistance = touchDistance(event.touches)
      startZoom((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2)
    }
    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length !== 2 || !gesture || !pinchStartDistance) return
      event.preventDefault()
      updateZoom((gesture.startScale * touchDistance(event.touches)) / pinchStartDistance)
    }
    const onTouchEnd = (event: TouchEvent) => {
      if (event.touches.length < 2) endZoom()
    }

    let turnDistance = 0
    let pausedUntil = 0
    let lastWheel = 0
    const onWheel = (event: WheelEvent) => {
      const distance = wheelPixels(event, viewer.clientHeight)
      if (!distance) return

      if (event.ctrlKey || event.metaKey) {
        event.preventDefault()
        if (!gesture) startZoom(event.clientX, event.clientY)
        if (gesture) updateZoom(gesture.scale * Math.exp(-distance * WHEEL_ZOOM_SPEED))
        clearTimeout(zoomEndTimer)
        zoomEndTimer = setTimeout(endZoom, WHEEL_ZOOM_END_MS)
        return
      }

      const direction = distance > 0 ? 1 : -1
      // Let the browser scroll a zoomed page until it is at the edge
      if (!optionsRef.current.singlePage || !isAtEdge(viewer, direction)) return
      event.preventDefault()
      const now = performance.now()
      if (now < pausedUntil) return
      if (now - lastWheel > WHEEL_RESET_MS) turnDistance = 0
      lastWheel = now
      turnDistance += distance
      if (Math.abs(turnDistance) < WHEEL_TURN_DISTANCE) return
      turnDistance = 0
      pausedUntil = now + WHEEL_PAUSE_MS
      optionsRef.current.onTurnPage(direction)
    }

    const abort = new AbortController()
    const { signal } = abort
    viewer.addEventListener('wheel', onWheel, { passive: false, signal })
    viewer.addEventListener('touchstart', onTouchStart, { passive: true, signal })
    viewer.addEventListener('touchmove', onTouchMove, { passive: false, signal })
    viewer.addEventListener('touchend', onTouchEnd, { signal })
    viewer.addEventListener('touchcancel', onTouchEnd, { signal })
    return () => {
      abort.abort()
      clearTimeout(zoomEndTimer)
    }
  }, [viewerRef])
}
