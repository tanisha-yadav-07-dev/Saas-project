import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { getSupabasePublicConfig } from '@/lib/supabase-config'

function applySecurityHeaders(response: NextResponse, contentSecurityPolicy: string) {
  response.headers.set('Content-Security-Policy', contentSecurityPolicy)
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  return response
}

// The middleware must live beside src/app so Next.js discovers it.
// A per-request nonce authorizes Next.js hydration scripts without unsafe-inline.
export async function middleware(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID())
  const { url: supabaseUrl, publishableKey } = getSupabasePublicConfig()
  let supabaseOrigin = ''
  let supabaseWebSocketOrigin = ''

  if (supabaseUrl) {
    try {
      const parsed = new URL(supabaseUrl)
      supabaseOrigin = parsed.origin
      supabaseWebSocketOrigin = parsed.protocol === 'https:' ? `wss://${parsed.host}` : `ws://${parsed.host}`
    } catch {
      // Invalid configuration is handled by the Supabase client.
    }
  }

  let analyticsOrigin = ''
  const analyticsSrc = process.env.ANALYTICS_SRC
  if (analyticsSrc) {
    try {
      const parsed = new URL(analyticsSrc)
      if (parsed.protocol === 'https:') analyticsOrigin = ` ${parsed.origin}`
    } catch {
      // Never widen script-src for an invalid analytics URL.
    }
  }

  const contentSecurityPolicy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://challenges.cloudflare.com https://hcaptcha.com https://*.hcaptcha.com${analyticsOrigin}`,
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline' https://hcaptcha.com https://*.hcaptcha.com",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self' ${supabaseOrigin} ${supabaseWebSocketOrigin} https://api.stripe.com https://challenges.cloudflare.com https://hcaptcha.com https://*.hcaptcha.com`,
    "frame-src 'self' https://checkout.stripe.com https://js.stripe.com https://challenges.cloudflare.com https://hcaptcha.com https://*.hcaptcha.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://checkout.stripe.com",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join('; ')

  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-nonce', nonce)
  requestHeaders.set('Content-Security-Policy', contentSecurityPolicy)

  let response = applySecurityHeaders(
    NextResponse.next({ request: { headers: requestHeaders } }),
    contentSecurityPolicy,
  )

  const supabase = createServerClient(
    supabaseUrl,
    publishableKey,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet, headers: Record<string, string> = {}) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          requestHeaders.set('cookie', request.cookies.toString())
          response = applySecurityHeaders(
            NextResponse.next({ request: { headers: requestHeaders } }),
            contentSecurityPolicy,
          )
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, {
              ...options,
              httpOnly: true,
              sameSite: 'lax',
              secure: process.env.NODE_ENV === 'production',
            }),
          )
          Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value))
        },
      },
    },
  )

  const { data: { user } } = await supabase.auth.getUser()
  const { pathname } = request.nextUrl

  if (!user && (pathname === '/scheduled' || pathname.startsWith('/scheduled/'))) {
    const url = request.nextUrl.clone()
    url.pathname = '/scheduled-access'
    url.search = '?next=%2Fscheduled'
    return applySecurityHeaders(NextResponse.redirect(url), contentSecurityPolicy)
  }

  if (!user && pathname.startsWith('/dashboard')) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    url.search = `?next=${encodeURIComponent(pathname)}`
    return applySecurityHeaders(NextResponse.redirect(url), contentSecurityPolicy)
  }

  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/webhooks).*)'],
}
