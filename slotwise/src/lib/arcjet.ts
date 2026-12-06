import 'server-only'
import arcjet, { detectBot, fixedWindow, shield } from '@arcjet/next'

type ProtectionProfile = 'app' | 'webhook' | 'auth'
type ProtectionResult =
  | { allowed: true }
  | { allowed: false; status: 403 | 429 | 503; code: 'not_authorized' | 'rate_limited' | 'security_unavailable'; retryAfter?: string }

const mode = process.env.INTEGRATION_MODE ?? (process.env.NODE_ENV === 'production' ? undefined : 'sandbox')
// Direct environment references are required by Next's Edge middleware bundler.
const key = mode === 'sandbox'
  ? process.env.ARCJET_KEY_SANDBOX
  : mode === 'live'
    ? process.env.ARCJET_KEY_LIVE
    : undefined
const appProtection = key
  ? arcjet({
      key,
      characteristics: ['ip.src'],
      rules: [
        shield({ mode: 'LIVE' }),
        detectBot({
          mode: 'LIVE',
          // Permit verified search crawlers and uptime monitors; block other detected automation.
          allow: [],
        }),
        fixedWindow({ mode: 'LIVE', window: '60s', max: 180 }),
      ],
    })
  : null

// Webhooks are authenticated by provider HMAC signatures, not browser bot heuristics.
// Keep WAF + an IP burst limit, while allowing Stripe and Shopify delivery agents.
const webhookProtection = key
  ? arcjet({
      key,
      characteristics: ['ip.src'],
      rules: [
        shield({ mode: 'LIVE' }),
        fixedWindow({ mode: 'LIVE', window: '60s', max: 90 }),
      ],
    })
  : null

// Login and signup get a much tighter IP budget in addition to the persistent per-email failure lockout.
const authProtection = key
  ? arcjet({
      key,
      characteristics: ['ip.src'],
      rules: [
        shield({ mode: 'LIVE' }),
        detectBot({ mode: 'LIVE', allow: [] }),
        fixedWindow({ mode: 'LIVE', window: '60s', max: 10 }),
      ],
    })
  : null

const accountProtection = key
  ? arcjet({
      key,
      rules: [
        fixedWindow({
          mode: 'LIVE',
          characteristics: ['userId'],
          window: '60s',
          max: 30,
        }),
      ],
    })
  : null

async function hashCharacteristic(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function denied(decision: { reason: { isRateLimit(): boolean } }): ProtectionResult {
  if (decision.reason.isRateLimit()) {
    return { allowed: false, status: 429, code: 'rate_limited', retryAfter: '60' }
  }
  return { allowed: false, status: 403, code: 'not_authorized' }
}

/**
 * Protect public pages and API routes before session refresh or business logic.
 * Production and preview fail closed when Arcjet is not configured or unavailable.
 */
export async function protectIncoming(request: Request, profile: ProtectionProfile = 'app'): Promise<ProtectionResult> {
  const client = profile === 'webhook' ? webhookProtection : profile === 'auth' ? authProtection : appProtection
  if (!client) {
    return process.env.NODE_ENV === 'production'
      ? { allowed: false, status: 503, code: 'security_unavailable', retryAfter: '60' }
      : { allowed: true }
  }

  try {
    const decision = await client.protect(request)
    if (decision.conclusion === 'ERROR') {
      return { allowed: false, status: 503, code: 'security_unavailable', retryAfter: '60' }
    }
    return decision.isDenied() ? denied(decision) : { allowed: true }
  } catch {
    return process.env.NODE_ENV === 'production'
      ? { allowed: false, status: 503, code: 'security_unavailable', retryAfter: '60' }
      : { allowed: true }
  }
}

/** Additional tenant/account budget after the caller has authenticated and verified membership. */
export async function protectAccountRequest(request: Request, userId: string): Promise<ProtectionResult> {
  if (!accountProtection) {
    return process.env.NODE_ENV === 'production'
      ? { allowed: false, status: 503, code: 'security_unavailable', retryAfter: '60' }
      : { allowed: true }
  }
  try {
    const decision = await accountProtection.protect(request, { userId: await hashCharacteristic(userId) })
    if (decision.conclusion === 'ERROR') {
      return { allowed: false, status: 503, code: 'security_unavailable', retryAfter: '60' }
    }
    return decision.isDenied() ? denied(decision) : { allowed: true }
  } catch {
    return process.env.NODE_ENV === 'production'
      ? { allowed: false, status: 503, code: 'security_unavailable', retryAfter: '60' }
      : { allowed: true }
  }
}

const exportProtection = key
  ? arcjet({
      key,
      rules: [
        fixedWindow({
          mode: 'LIVE',
          characteristics: ['userId'],
          window: '1h',
          max: 3,
        }),
      ],
    })
  : null

/** Strict per-account limit for high-cost personal-data exports. */
export async function protectSensitiveExport(request: Request, userId: string): Promise<ProtectionResult> {
  if (!exportProtection) {
    return process.env.NODE_ENV === 'production'
      ? { allowed: false, status: 503, code: 'security_unavailable', retryAfter: '60' }
      : { allowed: true }
  }
  try {
    const decision = await exportProtection.protect(request, {
      userId: await hashCharacteristic(userId),
    })
    if (decision.conclusion === 'ERROR') {
      return { allowed: false, status: 503, code: 'security_unavailable', retryAfter: '60' }
    }
    return decision.isDenied() ? denied(decision) : { allowed: true }
  } catch {
    return process.env.NODE_ENV === 'production'
      ? { allowed: false, status: 503, code: 'security_unavailable', retryAfter: '60' }
      : { allowed: true }
  }
}
