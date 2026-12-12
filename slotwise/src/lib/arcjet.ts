import 'server-only'

import arcjet, { detectBot, fixedWindow, request, shield } from '@arcjet/next'
import { NextResponse } from 'next/server'

type ProtectionProfile = 'auth' | 'billing' | 'chat' | 'oauth' | 'export' | 'webhook'

const key = process.env.ARCJET_KEY

// Arcjet clients are created once per server instance so its local cache is reused.
// All limits are keyed by the verified client IP supplied by the hosting platform.
const base = key
  ? arcjet({
      key,
      characteristics: ['ip.src'],
      rules: [shield({ mode: 'LIVE' })],
    })
  : null

const clients = base
  ? {
      auth: base
        .withRule(detectBot({ mode: 'LIVE', allow: [] }))
        .withRule(fixedWindow({ mode: 'LIVE', window: '1m', max: 10 })),
      billing: base
        .withRule(detectBot({ mode: 'LIVE', allow: [] }))
        .withRule(fixedWindow({ mode: 'LIVE', window: '1m', max: 5 })),
      chat: base
        .withRule(detectBot({ mode: 'LIVE', allow: [] }))
        .withRule(fixedWindow({ mode: 'LIVE', window: '1m', max: 20 })),
      oauth: base
        .withRule(detectBot({ mode: 'LIVE', allow: [] }))
        .withRule(fixedWindow({ mode: 'LIVE', window: '1m', max: 10 })),
      export: base
        .withRule(detectBot({ mode: 'LIVE', allow: [] }))
        .withRule(fixedWindow({ mode: 'LIVE', window: '1h', max: 3 })),
      // Third-party webhooks are authenticated by their provider signatures.
      // Apply Shield, but do not classify or rate-limit vendor delivery traffic.
      webhook: base,
    }
  : null

function unavailable() {
  return NextResponse.json(
    { error: 'Request protection is temporarily unavailable.' },
    { status: 503, headers: { 'Cache-Control': 'no-store' } },
  )
}

function blocked(status: number) {
  return NextResponse.json(
    { error: status === 429 ? 'Too many requests.' : 'Request blocked.' },
    { status, headers: { 'Cache-Control': 'no-store' } },
  )
}

async function evaluate(profile: ProtectionProfile, req: Request) {
  if (!clients) return 'unavailable' as const

  try {
    const decision = await clients[profile].protect(req)
    if (decision.isDenied()) {
      const rateLimited = decision.results.some((result) => result.reason.isRateLimit())
      return rateLimited ? 'rate_limited' as const : 'denied' as const
    }
    // Arcjet normally fails open on provider errors. This application deliberately
    // fails closed for protected operations so an unavailable protection service
    // cannot silently turn off the security gate.
    if (decision.isErrored()) return 'unavailable' as const
    return 'allowed' as const
  } catch {
    return 'unavailable' as const
  }
}

export async function protectApiRequest(req: Request, profile: ProtectionProfile) {
  const result = await evaluate(profile, req)
  if (result === 'allowed') return null
  if (result === 'rate_limited') return blocked(429)
  if (result === 'denied') return blocked(403)
  return unavailable()
}

export async function protectServerAction(profile: 'auth' | 'billing') {
  if (!clients) return 'unavailable' as const
  try {
    const req = await request()
    const decision = await clients[profile].protect(req)
    if (decision.isDenied()) return 'denied' as const
    if (decision.isErrored()) return 'unavailable' as const
    return 'allowed' as const
  } catch {
    return 'unavailable' as const
  }
}
