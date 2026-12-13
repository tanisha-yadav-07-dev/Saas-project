import { NextResponse } from 'next/server'
import { createClient } from '@/lib/server'
import { protectApiRequest } from '@/lib/arcjet'
import { safeNext } from '@/lib/util'

export async function GET(req: Request) {
  const blocked = await protectApiRequest(req, 'oauth')
  if (blocked) return blocked

  const url = new URL(req.url)
  const next = safeNext(url.searchParams.get('next'), '/booking')
  const code = url.searchParams.get('code')
  const providerError = url.searchParams.has('error') || url.searchParams.has('error_description')

  const loginUrl = new URL('/login', url.origin)
  loginUrl.searchParams.set('next', next)

  if (!code || code.length > 2048 || providerError) {
    loginUrl.searchParams.set('oauth_error', 'google')
    const response = NextResponse.redirect(loginUrl, 303)
    response.headers.set('Cache-Control', 'no-store')
    response.headers.set('Referrer-Policy', 'no-referrer')
    return response
  }

  // The one-time CAPTCHA gate runs before OAuth is initiated. The callback
  // only validates and exchanges Supabase's one-time PKCE code; it never
  // renders or requests a second CAPTCHA.
  const supabase = await createClient()
  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)
  if (exchangeError) {
    loginUrl.searchParams.set('oauth_error', 'google')
    const response = NextResponse.redirect(loginUrl, 303)
    response.headers.set('Cache-Control', 'no-store')
    response.headers.set('Referrer-Policy', 'no-referrer')
    return response
  }

  const { data: { user }, error: userError } = await supabase.auth.getUser()
  if (userError || !user) {
    await supabase.auth.signOut()
    loginUrl.searchParams.set('oauth_error', 'google')
    const response = NextResponse.redirect(loginUrl, 303)
    response.headers.set('Cache-Control', 'no-store')
    response.headers.set('Referrer-Policy', 'no-referrer')
    return response
  }

  const response = NextResponse.redirect(new URL(next, url.origin), 303)
  response.headers.set('Cache-Control', 'no-store')
  response.headers.set('Referrer-Policy', 'no-referrer')
  return response
}
