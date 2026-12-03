import 'server-only'
import { createServerClient } from '@supabase/ssr'
import { createClient as createSupabase } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import Stripe from 'stripe'

/** Per-request client acting as the signed-in user: every query goes through RLS. */
export async function createClient() {
  const store = await cookies()
  return createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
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

/** Service role: bypasses RLS. Only the Stripe webhook and two narrow lookups in actions.ts use it. */
export function createAdmin() {
  return createSupabase(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export const getStripe = () => new Stripe(process.env.STRIPE_SECRET_KEY!)
