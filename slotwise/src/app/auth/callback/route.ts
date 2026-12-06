import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { protectApiRequest } from '@/lib/arcjet'
import { safeNext } from '@/lib/util'

export async function GET(req: Request) {
  const blocked = await protectApiRequest(req, 'oauth')
  if (blocked) return blocked

  const url = new URL(req.url)
  const next = safeNext(url.searchParams.get('next'), '/booking')
  const code = url.searchParams.get('code')
  const providerError = url.searchParams.has('error') || url.searchParams.has('error_description')

  if (!code || code.length > 2048 || providerError) {
    const failed = new URL('/login', url.origin)
    failed.searchParams.set('next', next)
    failed.searchParams.set('oauth_error', 'google')
    const response = NextResponse.redirect(failed, 303)
    response.headers.set('Cache-Control', 'no-store')
    return response
  }

  // Do not exchange the PKCE code or establish a session until the user
  // completes Turnstile. Keep the one-time code in a short-lived HttpOnly
  // cookie; the browser never receives it in page markup or client JS.
  const flow = randomUUID()
  const cookieName = `slotwise_google_oauth_${flow}`
  const verifyUrl = new URL('/auth/verify', url.origin)
  verifyUrl.searchParams.set('flow', flow)
  verifyUrl.searchParams.set('next', next)

  const response = NextResponse.redirect(verifyUrl, 303)
  response.cookies.set(cookieName, code, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 180,
  })
  response.headers.set('Cache-Control', 'no-store')
  response.headers.set('Referrer-Policy', 'no-referrer')
  return response
}
