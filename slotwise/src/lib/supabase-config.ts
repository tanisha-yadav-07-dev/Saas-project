/**
 * Supabase credentials are consumed only by server-side code and middleware.
 * Keep these names free of NEXT_PUBLIC_ so keys are not bundled into browser JS.
 */

function jwtRole(value: string): string | null {
  const payload = value.split('.')[1]
  if (!payload) return null

  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
    const claims = JSON.parse(atob(padded)) as { role?: unknown }
    return typeof claims.role === 'string' ? claims.role : null
  } catch {
    return null
  }
}

function isPublishableKey(value: string): boolean {
  // Current Supabase publishable keys, or legacy anon JWTs.
  return value.startsWith('sb_publishable_') || jwtRole(value) === 'anon'
}

export function getSupabasePublicConfig() {
  const rawUrl = process.env.SUPABASE_PROJECT_URL?.trim() || process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const keyCandidates = [
    process.env.SUPABASE_PUBLISHABLE_KEY?.trim(),
    process.env.PUBLISHABLE_SUPABASE_URL?.trim(), // Backward compatibility for the user's existing Vercel variable name.
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim(),
  ].filter((value): value is string => Boolean(value))
  const publishableKey = keyCandidates.find(isPublishableKey)

  if (!rawUrl || !publishableKey) {
    throw new Error('Supabase server configuration is unavailable.')
  }

  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw new Error('Supabase server configuration is invalid.')
  }

  const localDevelopment = process.env.NODE_ENV !== 'production' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
  const trustedSupabaseHost = parsed.hostname.endsWith('.supabase.co') &&
    parsed.hostname !== 'supabase.co'

  if (
    (!localDevelopment && (parsed.protocol !== 'https:' || !trustedSupabaseHost || parsed.port !== '')) ||
    (localDevelopment && !['http:', 'https:'].includes(parsed.protocol)) ||
    !parsed.hostname ||
    parsed.username ||
    parsed.password ||
    (parsed.pathname !== '/' && parsed.pathname !== '') ||
    parsed.search ||
    parsed.hash
  ) {
    throw new Error('Supabase server configuration is invalid.')
  }

  return { url: parsed.origin, publishableKey }
}

/** Privileged key is accepted only in the server-only admin client. */
export function getSupabaseSecretKey(): string {
  const secretKey = process.env.SUPABASE_SECRET_KEY?.trim()
  if (!secretKey || (!secretKey.startsWith('sb_secret_') && jwtRole(secretKey) !== 'service_role')) {
    throw new Error('Supabase server configuration is unavailable.')
  }
  return secretKey
}
