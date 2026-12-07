import 'server-only'
import { createServerClient } from '@supabase/ssr'
import { createClient as createSupabase } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import Stripe from 'stripe'
import { getSupabasePublicConfig, getSupabaseSecretKey } from '@/lib/supabase-config'

/** Per-request client acting as the signed-in user: every query goes through RLS. */
export async function createClient() {
  const store = await cookies()
  const { url, publishableKey } = getSupabasePublicConfig()

  return createServerClient(url, publishableKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll(list) {
        try {
          list.forEach(({ name, value, options }) =>
            store.set(name, value, {
              ...options,
              httpOnly: true,
              sameSite: 'lax',
              secure: process.env.NODE_ENV === 'production',
            }),
          )
        } catch {
          // Server Components cannot mutate cookies; middleware refreshes the session.
        }
      },
    },
  })
}

/** Server-only secret client: bypasses RLS. Never import into client components. */
export function createAdmin() {
  const { url } = getSupabasePublicConfig()
  const secretKey = getSupabaseSecretKey()

  return createSupabase(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export const getStripe = () => {
  const secretKey = process.env.STRIPE_SECRET_KEY
  // This project is locked to Stripe Test Mode; a live key is rejected.
  if (!secretKey || !secretKey.startsWith('sk_test_')) {
    throw new Error('Stripe test-mode configuration is unavailable.')
  }
  return new Stripe(secretKey, { maxNetworkRetries: 2, timeout: 10_000 })
}
