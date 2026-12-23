import { withBasePath } from '@/lib/basePath'

/** The PDF.js version that the fork is tested with. It must match public/vendor/pdfjs-fork/wasm. */
export const EXPECTED_PDFJS_VERSION = '5.5.207'

export interface PdfViewport {
  width: number
  height: number
  convertToViewportPoint: (x: number, y: number) => [number, number]
  convertToViewportRectangle: (rect: number[]) => [number, number, number, number]
}

export interface PdfTextItem {
  str: string
  hasEOL: boolean
  /** [a, b, c, d, x, y] */
  transform: number[]
  height: number
}

export interface PdfAnnotation {
  subtype: string
  rect: number[]
  /** Only set when PDF.js accepts the protocol */
  url?: string
  dest?: unknown
}

export interface PdfOutlineNode {
  title: string
  dest: unknown
  url?: string | null
  items: PdfOutlineNode[]
}

export interface PdfRenderTask {
  promise: Promise<void>
  cancel: () => void
}

export interface PdfPageProxy {
  rotate: number
  getViewport: (options: { scale: number; rotation?: number }) => PdfViewport
  render: (options: { canvas: HTMLCanvasElement; viewport: PdfViewport; transform?: number[] }) => PdfRenderTask
  streamTextContent: () => ReadableStream
  /** Items without `str` are marks, not text */
  getTextContent: () => Promise<{ items: (PdfTextItem | { str?: undefined })[] }>
  getAnnotations: (options: { intent: 'display' }) => Promise<PdfAnnotation[]>
}

export interface PdfDocumentProxy {
  numPages: number
  getPage: (pageNumber: number) => Promise<PdfPageProxy>
  getOutline: () => Promise<PdfOutlineNode[] | null>
  getDestination: (name: string) => Promise<unknown[] | null>
  getPageIndex: (ref: unknown) => Promise<number>
}

export interface PdfLoadingTask {
  promise: Promise<PdfDocumentProxy>
  destroy: () => Promise<void>
}

export interface PdfTextLayer {
  textDivs: HTMLElement[]
  render: () => Promise<void>
  cancel: () => void
}

export interface PdfDataRangeTransport {
  requestDataRange: (begin: number, end: number) => void
  onDataRange: (begin: number, chunk: Uint8Array) => void
}

export interface PdfJsLib {
  version: string
  PDFDataRangeTransport: new (length: number, initialData: Uint8Array) => PdfDataRangeTransport
  GlobalWorkerOptions: { workerSrc: string }
  getDocument: (options: Record<string, unknown>) => PdfLoadingTask
  TextLayer: new (options: { textContentSource: ReadableStream; container: HTMLElement; viewport: PdfViewport }) => PdfTextLayer
}

let libPromise: Promise<PdfJsLib> | null = null

function vendorUrl(path: string): string {
  return new URL(withBasePath(`/vendor/${path}`), window.location.origin).href
}

/**
 * Load the PDF.js files that upstream copies to /vendor/pdfjs.
 * foliate-js does not export them, so the browser imports them by URL.
 */
export function loadPdfJs(): Promise<PdfJsLib> {
  libPromise ??= (import(/* webpackIgnore: true */ /* turbopackIgnore: true */ vendorUrl('pdfjs/pdf.mjs')) as Promise<PdfJsLib>).then(
    (lib) => {
      if (lib.version !== EXPECTED_PDFJS_VERSION) {
        console.warn(`[PdfReader] PDF.js is ${lib.version}, but the fork is tested with ${EXPECTED_PDFJS_VERSION}`)
      }
      lib.GlobalWorkerOptions.workerSrc = vendorUrl('pdfjs/pdf.worker.mjs')
      return lib
    },
    (error) => {
      // Let the next open try again
      libPromise = null
      throw error
    }
  )
  return libPromise
}

const RANGE_CHUNK_SIZE = 65536
const RANGE_ATTEMPTS = 3
const RETRY_DELAY_MS = 1000

async function fetchRange(url: string, begin: number, end: number, signal: AbortSignal): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { headers: { Accept: 'application/json', Range: `bytes=${begin}-${end - 1}` }, signal })
      if (!response.ok) throw new Error(`Failed to load the PDF (${response.status})`)
      return response
    } catch (error) {
      if (signal.aborted || attempt === RANGE_ATTEMPTS) throw error
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS * attempt))
    }
  }
}

/**
 * Open a PDF and read only the parts that are needed: rulebooks can be hundreds of MB.
 *
 * PDF.js can request ranges itself, but only if the first response has Content-Length. Next sends
 * route responses chunked, without that header. The size in Content-Range is always there.
 */
export async function openPdf(lib: PdfJsLib, url: string, signal: AbortSignal, onError: (error: unknown) => void): Promise<PdfLoadingTask> {
  const response = await fetchRange(url, 0, RANGE_CHUNK_SIZE, signal)
  const data = new Uint8Array(await response.arrayBuffer())
  const total = response.status === 206 ? Number(response.headers.get('content-range')?.split('/')[1]) : data.length
  if (!Number.isInteger(total)) throw new Error('The server did not send the size of the PDF')

  let source: Record<string, unknown> = { data }
  if (data.length < total) {
    const range = new lib.PDFDataRangeTransport(total, data)
    range.requestDataRange = (begin, end) => {
      fetchRange(url, begin, end, signal)
        .then((part) => part.arrayBuffer())
        .then((buffer) => range.onDataRange(begin, new Uint8Array(buffer)))
        .catch((error) => {
          // PDF.js has no way to report a failed range. It would wait for ever.
          if (!signal.aborted) onError(error)
        })
    }
    source = { range, rangeChunkSize: RANGE_CHUNK_SIZE }
  }

  signal.throwIfAborted()
  return lib.getDocument({
    ...source,
    // disableAutoFetch has no effect unless streaming is off too
    disableAutoFetch: true,
    disableStream: true,
    isEvalSupported: false,
    cMapUrl: vendorUrl('pdfjs/cmaps/'),
    standardFontDataUrl: vendorUrl('pdfjs/standard_fonts/'),
    // JPEG 2000 and JBIG2 decoders. Upstream does not ship these.
    wasmUrl: vendorUrl('pdfjs-fork/wasm/')
  })
}
