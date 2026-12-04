import 'server-only'

export type IntegrationMode = 'sandbox' | 'live'
export type PaidPlan = 'pro' | 'enterprise'

export function getArcjetKey(): string {
  const mode = getIntegrationMode()
  if (!mode) return ''
  return process.env[`ARCJET_KEY_${mode.toUpperCase()}`] ?? ''
}

export function getSupabasePublicConfig() {
  const mode = getIntegrationMode()
  if (mode === 'sandbox') return {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL_SANDBOX ?? '',
    publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_SANDBOX ?? '',
  }
  if (mode === 'live') return {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL_LIVE ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_LIVE ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
  }
  return { url: '', publishableKey: '' }
}

export function getSupabaseSecretKey(): string {
  const mode = getIntegrationMode()
  if (mode === 'sandbox') return process.env.SUPABASE_SECRET_KEY_SANDBOX ?? ''
  if (mode === 'live') return process.env.SUPABASE_SECRET_KEY_LIVE ?? process.env.SUPABASE_SECRET_KEY ?? ''
  return ''
}

/**
 * Production must explicitly choose live; Preview must explicitly choose sandbox.
 * There is intentionally no fallback to legacy unsuffixed provider keys.
 */
export function getIntegrationMode(): IntegrationMode | null {
  const value = process.env.INTEGRATION_MODE
  if (value === 'sandbox' || value === 'live') return value
  if (process.env.NODE_ENV !== 'production') return 'sandbox'
  return null
}

function selectedSecret(name: string): string {
  const mode = getIntegrationMode()
  if (!mode) return ''
  return process.env[`${name}_${mode.toUpperCase()}`] ?? ''
}

export function getStripeSecretKey(): string {
  const mode = getIntegrationMode()
  const key = selectedSecret('STRIPE_SECRET_KEY')
  if (!key || (mode === 'sandbox' && !key.startsWith('rk_test_')) || (mode === 'live' && !key.startsWith('rk_live_'))) {
    throw new Error('Stripe is not configured for the selected integration mode')
  }
  return key
}

export function getStripeWebhookSecret(): string {
  const key = selectedSecret('STRIPE_WEBHOOK_SECRET')
  if (!key.startsWith('whsec_')) throw new Error('Stripe webhook secret is not configured for the selected integration mode')
  return key
}

export function getStripePriceId(plan: PaidPlan): string {
  const key = selectedSecret(plan === 'pro' ? 'STRIPE_PRICE_PRO' : 'STRIPE_PRICE_ENTERPRISE')
  if (!key.startsWith('price_')) throw new Error('Stripe price is not configured for the selected integration mode')
  return key
}

export function getShopifyApiKey(): string {
  const key = selectedSecret('SHOPIFY_API_KEY')
  if (!key) throw new Error('Shopify API key is not configured for the selected integration mode')
  return key
}

export function getShopifyApiSecret(): string {
  const key = selectedSecret('SHOPIFY_API_SECRET')
  if (!key) throw new Error('Shopify API secret is not configured for the selected integration mode')
  return key
}

export function getShopifyTokenEncryptionKey(): string {
  const key = selectedSecret('SHOPIFY_TOKEN_ENCRYPTION_KEY')
  if (!key) throw new Error('Shopify token encryption key is not configured for the selected integration mode')
  return key
}

export function getGroqApiKey(): string {
  const key = selectedSecret('GROQ_API_KEY')
  if (!key) throw new Error('Groq API key is not configured for the selected integration mode')
  return key
}

export function integrationReadiness() {
  const mode = getIntegrationMode()
  const present = (name: string) => !!selectedSecret(name)
  return {
    mode: mode ?? 'not_configured',
    arcjet: { configured: mode !== null && !!getArcjetKey(), secret: getArcjetKey() ? '••••••••' : '', scope: 'environment' },
    stripe: {
      configured: mode !== null && present('STRIPE_SECRET_KEY') && present('STRIPE_WEBHOOK_SECRET') &&
        present('STRIPE_PRICE_PRO') && present('STRIPE_PRICE_ENTERPRISE'),
      secret: present('STRIPE_SECRET_KEY') ? '••••••••' : '',
      webhook: present('STRIPE_WEBHOOK_SECRET') ? '••••••••' : '',
      prices: present('STRIPE_PRICE_PRO') && present('STRIPE_PRICE_ENTERPRISE'),
      scope: 'platform',
    },
    shopify: {
      configured: mode !== null && present('SHOPIFY_API_KEY') && present('SHOPIFY_API_SECRET') && present('SHOPIFY_TOKEN_ENCRYPTION_KEY'),
      secret: present('SHOPIFY_API_SECRET') ? '••••••••' : '',
      scope: 'organization_connection',
    },
    groq: {
      configured: mode !== null && present('GROQ_API_KEY'),
      secret: present('GROQ_API_KEY') ? '••••••••' : '',
      quotaProfile: mode === 'sandbox' ? 'sandbox_low_quota' : mode === 'live' ? 'production_quota' : 'disabled',
      scope: 'platform',
    },
  }
}
