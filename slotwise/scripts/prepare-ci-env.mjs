import { writeFileSync, rmSync } from 'node:fs'

const ciOnlyValues = {
  NEXT_PUBLIC_SUPABASE_URL_SANDBOX: 'https://slotwise-ci.supabase.co',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_SANDBOX: 'sb_publishable_ci',
  SUPABASE_SECRET_KEY_SANDBOX: 'sb_secret_ci',
  ARCJET_KEY_SANDBOX: 'ajkey_ci',
  INTEGRATION_MODE: 'sandbox',
  STRIPE_SECRET_KEY_SANDBOX: 'rk_test_ci',
  STRIPE_WEBHOOK_SECRET_SANDBOX: 'whsec_ci',
  STRIPE_PRICE_PRO_SANDBOX: 'price_ci_pro',
  STRIPE_PRICE_ENTERPRISE_SANDBOX: 'price_ci_enterprise',
  SITE_URL: 'https://slotwise-ci.example',
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'ci_turnstile_site',
  TURNSTILE_SECRET_KEY: 'ci_turnstile_secret',
  AUTH_RATE_LIMIT_SECRET: 'ci'.repeat(32),
  SHOPIFY_API_KEY_SANDBOX: 'ci_shopify_key',
  SHOPIFY_API_SECRET_SANDBOX: 'ci'.repeat(24),
  SHOPIFY_TOKEN_ENCRYPTION_KEY_SANDBOX: Buffer.alloc(32).toString('base64'),
  GROQ_API_KEY_SANDBOX: 'gsk_ci',
}

const file = '.env.local'
rmSync(file, { force: true })
writeFileSync(file, Object.entries(ciOnlyValues).map(([key, value]) => `${key}=${value}`).join('\n') + '\n', {
  encoding: 'utf8',
  mode: 0o600,
})
