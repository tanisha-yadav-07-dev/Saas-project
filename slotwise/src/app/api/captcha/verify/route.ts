import { NextResponse } from 'next/server'
import { readBoundedText } from '@/lib/request-body'
import { createAdmin, createClient } from '@/lib/server'

export const runtime = 'nodejs'

type SiteverifyResponse = {
  success?: boolean
  hostname?: string
  action?: string
}

function allowedHostnames() {
  const configured = (process.env.TURNSTILE_ALLOWED_HOSTNAMES ?? '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean)

  const values = [...configured]
  if (process.env.SITE_URL) {
    try { values.push(new URL(process.env.SITE_URL).hostname.toLowerCase()) } catch {}
  }
  if (process.env.VERCEL_URL) values.push(process.env.VERCEL_URL.split(':')[0].toLowerCase())
  return new Set(values)
}

export async function POST(request: Request) {
  // Reject cross-origin submissions; the token is still verified server-side and single-use.
  const origin = request.headers.get('origin')
  if (!origin || origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: 'Verification request rejected.' }, { status: 403 })
  }

  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in before verification.' }, { status: 401 })

  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
  const secret = process.env.TURNSTILE_SECRET_KEY
  const hosts = allowedHostnames()
  if (!siteKey || !secret || hosts.size === 0) {
    return NextResponse.json({ error: 'Human verification is not configured. Please contact the site owner.' }, { status: 503 })
  }

  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return NextResponse.json({ error: 'Invalid verification request.' }, { status: 415 })
  }
  const rawBody = await readBoundedText(request, 4096)
  if (!rawBody) return NextResponse.json({ error: 'Invalid verification request.' }, { status: 400 })

  let body: unknown
  try { body = JSON.parse(rawBody) } catch {
    return NextResponse.json({ error: 'Invalid verification request.' }, { status: 400 })
  }

  const token = body && typeof body === 'object' && 'token' in body ? (body as { token?: unknown }).token : null
  if (typeof token !== 'string' || token.length < 10 || token.length > 2048) {
    return NextResponse.json({ error: 'Complete the human check and try again.' }, { status: 400 })
  }

  let result: SiteverifyResponse
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret, response: token }),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) return NextResponse.json({ error: 'Verification service is temporarily unavailable.' }, { status: 503 })
    result = await response.json() as SiteverifyResponse
  } catch {
    return NextResponse.json({ error: 'Verification service is temporarily unavailable.' }, { status: 503 })
  }

  const hostname = result.hostname?.toLowerCase() ?? ''
  if (!result.success || result.action !== 'slotwise_access' || !hosts.has(hostname)) {
    return NextResponse.json({ error: 'Human verification failed. Please try again.' }, { status: 403 })
  }

  // Only this server route can set the trusted timestamp; authenticated users have no UPDATE grant for it.
  const verifiedAt = new Date().toISOString()
  const { error } = await createAdmin()
    .from('member_profiles')
    .upsert({ user_id: user.id, captcha_verified_at: verifiedAt }, { onConflict: 'user_id' })

  if (error) return NextResponse.json({ error: 'Verification could not be saved. Please try again.' }, { status: 503 })

  return NextResponse.json({ verified: true }, { headers: { 'Cache-Control': 'no-store' } })
}
