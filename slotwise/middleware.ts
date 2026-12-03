import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

// Refreshes the Supabase session on every request and keeps tokens in HttpOnly cookies (never localStorage).
export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers: Record<string, string> = {}) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        response = NextResponse.next({ request })
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, {
            ...options, httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production',
          }),
        )
        Object.entries(headers).forEach(([k, v]) => response.headers.set(k, v))
      },
    },
  })

  const { data: { user } } = await supabase.auth.getUser() // verified with the Auth server, not just decoded
  const { pathname } = request.nextUrl
  if (!user && (pathname === '/scheduled' || pathname.startsWith('/scheduled/'))) {
    const url = request.nextUrl.clone()
    url.pathname = '/scheduled-access'
    url.search = '?next=%2Fscheduled'
    return NextResponse.redirect(url)
  }
  if (!user && pathname.startsWith('/dashboard')) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    url.search = `?next=${encodeURIComponent(pathname)}`
    return NextResponse.redirect(url)
  }
  return response
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico|api/webhooks).*)'] }
