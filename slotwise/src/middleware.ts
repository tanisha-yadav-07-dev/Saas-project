import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

function applySecurityHeaders(response: NextResponse, contentSecurityPolicy: string) {
  response.headers.set('Content-Security-Policy', contentSecurityPolicy)
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  response.headers.set('X-Content-Type-Options', 'nosniff')
  response.headers.set('X-Frame-Options', 'DENY')
  return response
}

// The middleware must live beside src/app so Next.js discovers it.
// A per-request nonce authorizes Next.js hydration scripts without unsafe-inline.
export async function middleware(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID())
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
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

  const turnstileOrigin = 'https://challenges.cloudflare.com'
  const contentSecurityPolicy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${analyticsOrigin} ${turnstileOrigin}`,
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self' ${supabaseOrigin} ${supabaseWebSocketOrigin} https://api.stripe.com ${turnstileOrigin}`,
    `frame-src 'self' https://checkout.stripe.com https://js.stripe.com ${turnstileOrigin}`,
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
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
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

  // The verification endpoint and page must remain reachable while the gate is active.
  // OAuth callbacks must also finish so the newly established session can be challenged.
  const captchaExempt =
    pathname === '/captcha' ||
    pathname.startsWith('/captcha/') ||
    pathname === '/api/captcha/verify' ||
    pathname.startsWith('/auth/') ||
    pathname.startsWith('/api/webhooks/')

  if (user && !captchaExempt) {
    // Fail closed: a missing row, expired timestamp, or database error never grants access.
    const { data: profile, error } = await supabase
      .from('member_profiles')
      .select('captcha_verified_at')
      .eq('user_id', user.id)
      .maybeSingle()

    const verifiedAt = profile?.captcha_verified_at ? Date.parse(profile.captcha_verified_at) : NaN
    const isVerified = !error && Number.isFinite(verifiedAt) &&
      verifiedAt <= Date.now() && Date.now() - verifiedAt < 24 * 60 * 60 * 1000

    if (!isVerified) {
      const url = request.nextUrl.clone()
      url.pathname = '/captcha'
      url.search = ''
      url.searchParams.set('next', `${pathname}${request.nextUrl.search}`)
      return applySecurityHeaders(NextResponse.redirect(url), contentSecurityPolicy)
    }
  }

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
