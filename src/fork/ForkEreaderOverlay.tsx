'use client'

import EreaderOverlay from '@/components/ereader/EreaderOverlay'
import PdfReader from '@/fork/pdf/PdfReader'
import type { ComponentProps } from 'react'

/** Sends PDFs to the fork reader and every other format to the upstream reader. */
export default function ForkEreaderOverlay(props: ComponentProps<typeof EreaderOverlay>) {
  if (props.ebookFormat.toLowerCase() !== 'pdf') return <EreaderOverlay {...props} />
  if (!props.isOpen) return null
  return <PdfReader key={`${props.libraryItemId}-${props.fileId ?? 'primary'}`} {...props} />
}
