'use client'

import { updateEbookProgressAction } from '@/app/actions/ebookActions'
import { useEffect, useRef } from 'react'

const SAVE_DELAY_MS = 2000

/** Save the page a short time after it changes, and at once when the reader closes. */
export function usePdfProgress(libraryItemId: string, page: number, numPages: number, savedPage: number, enabled: boolean): void {
  const lastSavedRef = useRef(savedPage)
  const pendingRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (!enabled || !numPages || page === lastSavedRef.current) {
      // Going back to the saved page cancels an earlier, unsaved change
      pendingRef.current = null
      return
    }
    const save = () => {
      pendingRef.current = null
      const previous = lastSavedRef.current
      lastSavedRef.current = page
      updateEbookProgressAction(libraryItemId, { ebookLocation: page, ebookProgress: (page - 1) / numPages }).catch((error) => {
        console.error('Failed to save PDF progress', error)
        lastSavedRef.current = previous
      })
    }
    pendingRef.current = save
    const timer = setTimeout(save, SAVE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [enabled, libraryItemId, numPages, page])

  useEffect(() => () => pendingRef.current?.(), [])
}
