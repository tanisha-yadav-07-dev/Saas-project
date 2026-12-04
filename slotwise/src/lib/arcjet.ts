import 'server-only'
import arcjet, { detectBot, fixedWindow, sensitiveInfo, shield } from '@arcjet/next'

type ProtectionProfile = 'app' | 'webhook'
type ProtectionResult =
  | { allowed: true }
  | { allowed: false; status: 400 | 403 | 429 | 503; code: 'sensitive_info' | 'not_authorized' | 'rate_limited' | 'security_unavailable'; retryAfter?: string }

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
          allow: ['CATEGORY:SEARCH_ENGINE', 'CATEGORY:MONITOR'],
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

function denied(decision: { reason: { isRateLimit(): boolean; isSensitiveInfo(): boolean } }): ProtectionResult {
  if (decision.reason.isSensitiveInfo()) return { allowed: false, status: 400, code: 'sensitive_info' }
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
  const client = profile === 'webhook' ? webhookProtection : appProtection
  if (!client) {
    return process.env.NODE_ENV === 'production'
      ? { allowed: false, status: 503, code: 'security_unavailable', retryAfter: '60' }
      : { allowed: true }
  }

  try {
    const decision = await client.protect(request)
    return decision.isDenied() ? denied(decision) : { allowed: true }
  } catch {
    return process.env.NODE_ENV === 'production'
      ? { allowed: false, status: 503, code: 'security_unavailable', retryAfter: '60' }
      : { allowed: true }
  }
}

/** Mimi-specific local PII screening and a per-user burst budget. */
export async function protectMimiRequest(request: Request, userId: string): Promise<ProtectionResult> {
  if (!mimiProtection) {
    return process.env.NODE_ENV === 'production'
      ? { allowed: false, status: 503, code: 'security_unavailable', retryAfter: '60' }
      : { allowed: true }
  }
  try {
    const decision = await mimiProtection.protect(request, { userId })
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
    const decision = await accountProtection.protect(request, { userId })
    return decision.isDenied() ? denied(decision) : { allowed: true }
  } catch {
    return process.env.NODE_ENV === 'production'
      ? { allowed: false, status: 503, code: 'security_unavailable', retryAfter: '60' }
      : { allowed: true }
  }
}
