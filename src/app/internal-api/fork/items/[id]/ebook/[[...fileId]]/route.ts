import { getProxiedFileSecurityHeaders } from '@/lib/proxyFileSecurity'
import { attachRefreshedSessionCookies, buildBackendUrl, fetchBackendWithCookieRefresh, invalidPathParamResponse } from '@/lib/serverBackendProxy'
import { cookies } from 'next/headers'
import { NextRequest, NextResponse } from 'next/server'

const FORWARDED_HEADERS = ['content-range', 'accept-ranges']

/**
 * Stream an ebook file and forward Range, so the PDF reader can request only the parts it needs.
 * The upstream ebook route reads the whole file into memory first.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; fileId?: string[] }> }) {
  const { id, fileId = [] } = await params
  if (fileId.length > 1) return invalidPathParamResponse()

  const backendUrl = fileId.length ? buildBackendUrl`/api/items/${id}/ebook/${fileId[0]}` : buildBackendUrl`/api/items/${id}/ebook`
  if (!backendUrl) return invalidPathParamResponse()

  const range = request.headers.get('range')
  try {
    const result = await fetchBackendWithCookieRefresh(backendUrl, await cookies(), {
      headers: range ? { Range: range } : undefined,
      // Stop reading the file when the reader closes
      signal: request.signal
    })
    if (!result.ok) {
      return attachRefreshedSessionCookies(NextResponse.json({ error: result.error }, { status: result.status }), result.refreshedTokens)
    }

    const { upstream, refreshedTokens } = result
    const headers = new Headers(getProxiedFileSecurityHeaders(upstream.headers.get('content-type')).headers)
    for (const name of FORWARDED_HEADERS) {
      const value = upstream.headers.get(name)
      if (value) headers.set(name, value)
    }
    headers.set('Cache-Control', 'private, no-store')

    return attachRefreshedSessionCookies(new NextResponse(upstream.body, { status: upstream.status, headers }), refreshedTokens)
  } catch (error) {
    if (request.signal.aborted) return new NextResponse(null, { status: 499 })
    console.error('[ForkEbookProxy] Failed to fetch ebook', error)
    return NextResponse.json({ error: 'Failed to fetch ebook' }, { status: 500 })
  }
}
