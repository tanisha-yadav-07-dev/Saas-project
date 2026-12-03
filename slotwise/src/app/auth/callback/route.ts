import { NextResponse } from 'next/server'
import { createClient } from '@/lib/server'
import { safeNext } from '@/lib/util'

export async function GET(req: Request) {
  const url = new URL(req.url)
  const next = safeNext(url.searchParams.get('next'), '/booking')
  const code = url.searchParams.get('code')
  const providerError = url.searchParams.has('error') || url.searchParams.has('error_description')

  if (!code || providerError) {
    const failed = new URL('/login', url.origin)
    failed.searchParams.set('next', next)
    failed.searchParams.set('oauth_error', 'google')
    return NextResponse.redirect(failed)
  }

  const { error } = await (await createClient()).auth.exchangeCodeForSession(code)
  if (error) {
    const failed = new URL('/login', url.origin)
    failed.searchParams.set('next', next)
    failed.searchParams.set('oauth_error', 'google')
    return NextResponse.redirect(failed)
  }

  return NextResponse.redirect(new URL(next, url.origin))
}
