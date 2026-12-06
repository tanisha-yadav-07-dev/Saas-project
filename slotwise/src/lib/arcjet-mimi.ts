import 'server-only'
import arcjet, { fixedWindow, sensitiveInfo } from '@arcjet/next'
import { getArcjetKey } from '@/lib/integration-secrets'

type MimiProtectionResult =
  | { allowed: true }
  | { allowed: false; status: 400 | 429 | 503; code: 'sensitive_info' | 'rate_limited' | 'security_unavailable'; retryAfter?: string }

const key = getArcjetKey()

async function hashUserId(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}
const mimiProtection = key
  ? arcjet({
      key,
      rules: [
        // The built-in Arcjet engine scans locally; prompt content is not sent to Arcjet.
        sensitiveInfo({
          mode: 'LIVE',
          deny: ['CREDIT_CARD_NUMBER', 'EMAIL', 'PHONE_NUMBER', 'IP_ADDRESS'],
        }),
        fixedWindow({
          mode: 'LIVE',
          characteristics: ['userId'],
          window: '60s',
          max: 30,
        }),
      ],
    })
  : null

/** Local PII screening and per-user burst protection before any Groq request. */
export async function protectMimiRequest(request: Request, userId: string): Promise<MimiProtectionResult> {
  if (!mimiProtection) {
    return process.env.NODE_ENV === 'production'
      ? { allowed: false, status: 503, code: 'security_unavailable', retryAfter: '60' }
      : { allowed: true }
  }
  try {
    const decision = await mimiProtection.protect(request, { userId: await hashUserId(userId) })
    if (decision.conclusion === 'ERROR') {
      return { allowed: false, status: 503, code: 'security_unavailable', retryAfter: '60' }
    }
    if (!decision.isDenied()) return { allowed: true }
    if (decision.reason.isSensitiveInfo()) return { allowed: false, status: 400, code: 'sensitive_info' }
    if (decision.reason.isRateLimit()) return { allowed: false, status: 429, code: 'rate_limited', retryAfter: '60' }
    return { allowed: false, status: 429, code: 'rate_limited', retryAfter: '60' }
  } catch {
    return process.env.NODE_ENV === 'production'
      ? { allowed: false, status: 503, code: 'security_unavailable', retryAfter: '60' }
      : { allowed: true }
  }
}
