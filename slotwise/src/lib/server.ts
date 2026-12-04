import 'server-only'
import { createServerClient } from '@supabase/ssr'
import { createClient as createSupabase } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import Stripe from 'stripe'

/** Per-request client acting as the signed-in user: every query goes through RLS. */
export async function createClient() {
  const store = await cookies()
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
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
  return createSupabase(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

/** This demo is test-only: live-mode credentials are rejected on every server path. */
export function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY
  if (!key || !/^(sk|rk)_test_/.test(key)) {
    throw new Error('Stripe is disabled unless a test-mode API key is configured')
  }
  return new Stripe(key)
}
