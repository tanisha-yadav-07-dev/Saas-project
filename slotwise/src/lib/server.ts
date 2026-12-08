import 'server-only'
import { createServerClient } from '@supabase/ssr'
import { createClient as createSupabase } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import Stripe from 'stripe'
import { getStripeSecretKey, getSupabasePublicConfig, getSupabaseSecretKey } from '@/lib/integration-secrets'

/** Per-request client acting as the signed-in user: every query goes through RLS. */
export async function createClient() {
  const store = await cookies()
  const config = getSupabasePublicConfig()
  if (!config.url || !config.publishableKey) throw new Error('Supabase public client is not configured for the selected environment')
  return createServerClient(config.url, config.publishableKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll(list) {
        try {
          list.forEach(({ name, value, options }) =>
            store.set(name, value, { ...options, httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' }))
        } catch { /* called from a Server Component: middleware already refreshed the session */ }
      },
    },
  })
}

/** Server-only secret client: bypasses RLS. Never expose this key to browser code. */
export function createAdmin() {
  const config = getSupabasePublicConfig()
  const key = getSupabaseSecretKey()
  if (!config.url || !key) throw new Error('Server database credential is not configured for the selected environment')
  return createSupabase(config.url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export const getStripe = () => new Stripe(getStripeSecretKey())
