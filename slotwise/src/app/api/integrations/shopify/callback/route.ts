import { NextRequest, NextResponse } from 'next/server'
import { createHmac } from 'node:crypto'
import { createClient, createAdmin } from '@/lib/server'
import { encryptShopifyToken, safeEqual, signShopifyState } from '@/lib/shopify-crypto'
import { getShopifyApiKey, getShopifyApiSecret, getShopifyTokenEncryptionKey } from '@/lib/integration-secrets'

export const runtime = 'nodejs'

type OAuthState = { orgId: string; orgSlug: string; userId: string; shop: string; expiresAt: number; nonce: string }
type TokenResponse = {
  access_token?: string
  refresh_token?: string
  expires_in?: number
  refresh_token_expires_in?: number
  scope?: string
}

const SITE = () => (process.env.SITE_URL ?? '').replace(/\/$/, '')
const SHOP_PATTERN = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/

function validCallbackHmac(params: URLSearchParams) {
  const received = params.get('hmac')
  let secret: string
  try { secret = getShopifyApiSecret() } catch { return false }
  if (!received) return false
  const message = [...params.entries()]
    .filter(([key]) => key !== 'hmac' && key !== 'signature')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join('&')
  const expected = createHmac('sha256', secret).update(message).digest('hex')
  return safeEqual(received, expected)
}


function fail(request: NextRequest, code: string, slug?: string) {
  const url = new URL('/dashboard', SITE() || request.url)
  if (slug) url.searchParams.set('org', slug)
  url.searchParams.set('shopify', code)
  const response = NextResponse.redirect(url)
  response.cookies.delete('slotwise_shopify_oauth')
  return response
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const shop = params.get('shop')?.toLowerCase() ?? ''
  const code = params.get('code')
  const state = params.get('state') ?? ''
  if (!SHOP_PATTERN.test(shop) || !code || !state || !validCallbackHmac(params)) return fail(request, 'verification_failed')

  const cookieState = request.cookies.get('slotwise_shopify_oauth')?.value
  if (!cookieState || !safeEqual(cookieState, state)) return fail(request, 'state_failed')

  const [payload, signature] = state.split('.')
  if (!payload || !signature || !safeEqual(signature, signShopifyState(payload))) return fail(request, 'state_failed')

  let context: OAuthState
  try {
    context = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as OAuthState
  } catch {
    return fail(request, 'state_failed')
  }
  if (!context.orgId || !context.userId || !context.orgSlug || !context.nonce || context.expiresAt < Date.now() || context.shop !== shop) {
    return fail(request, 'state_expired', context.orgSlug)
  }

  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user || user.id !== context.userId) return fail(request, 'session_changed', context.orgSlug)
  const { data: membership } = await sb.from('org_members').select('role').eq('org_id', context.orgId).eq('user_id', user.id).maybeSingle()
  if (!membership || membership.role !== 'owner') return fail(request, 'forbidden', context.orgSlug)

  let apiKey = ''
  let apiSecret = ''
  try { apiKey = getShopifyApiKey(); apiSecret = getShopifyApiSecret(); getShopifyTokenEncryptionKey() } catch { /* fail closed below */ }
  const site = SITE()
  if (!apiKey || !apiSecret || !site) {
    return fail(request, 'not_configured', context.orgSlug)
  }

  let token: TokenResponse
  try {
    const response = await fetch(`https://${shop}/admin/oauth/access_token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: apiKey,
        client_secret: apiSecret,
        code,
        expiring: '1',
      }),
      cache: 'no-store',
    })
    if (!response.ok) return fail(request, 'token_exchange_failed', context.orgSlug)
    token = await response.json() as TokenResponse
  } catch {
    return fail(request, 'token_exchange_failed', context.orgSlug)
  }

  if (!token.access_token || !token.refresh_token || !token.expires_in || !token.refresh_token_expires_in) {
    return fail(request, 'token_response_invalid', context.orgSlug)
  }

  const serviceClient = createAdmin()
  const { error } = await serviceClient.from('shopify_connections').upsert({
    org_id: context.orgId,
    shop_domain: shop,
    access_token_encrypted: encryptShopifyToken(token.access_token),
    refresh_token_encrypted: encryptShopifyToken(token.refresh_token),
    access_token_expires_at: new Date(Date.now() + token.expires_in * 1000).toISOString(),
    refresh_token_expires_at: new Date(Date.now() + token.refresh_token_expires_in * 1000).toISOString(),
    granted_scopes: token.scope ?? '',
    connected_by: user.id,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'org_id' })
  if (error) return fail(request, 'save_failed', context.orgSlug)

  // Register all mandatory Shopify privacy topics before treating the integration as connected.
  const callbackUrl = `${site}/api/webhooks/shopify`
  const mutation = `mutation {
    appUninstalled: webhookSubscriptionCreate(topic: APP_UNINSTALLED, webhookSubscription: {callbackUrl: "${callbackUrl}", format: JSON}) { userErrors { field message } }
    customersDataRequest: webhookSubscriptionCreate(topic: CUSTOMERS_DATA_REQUEST, webhookSubscription: {callbackUrl: "${callbackUrl}", format: JSON}) { userErrors { field message } }
    customersRedact: webhookSubscriptionCreate(topic: CUSTOMERS_REDACT, webhookSubscription: {callbackUrl: "${callbackUrl}", format: JSON}) { userErrors { field message } }
    shopRedact: webhookSubscriptionCreate(topic: SHOP_REDACT, webhookSubscription: {callbackUrl: "${callbackUrl}", format: JSON}) { userErrors { field message } }
  }`
  try {
    const response = await fetch(`https://${shop}/admin/api/${process.env.SHOPIFY_API_VERSION ?? '2026-10'}/graphql.json`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Shopify-Access-Token': token.access_token },
      body: JSON.stringify({ query: mutation }),
      cache: 'no-store',
    })
    const result = await response.json() as {
      errors?: unknown[]
      data?: Record<string, { userErrors?: Array<{ message: string }> }>
    }
    const topics = ['appUninstalled', 'customersDataRequest', 'customersRedact', 'shopRedact']
    const failed = !response.ok || !!result.errors?.length ||
      topics.some((topic) => (result.data?.[topic]?.userErrors?.length ?? 0) > 0)
    if (failed) {
      await serviceClient.from('shopify_connections').delete().eq('org_id', context.orgId)
      return fail(request, 'privacy_webhooks_failed', context.orgSlug)
    }
  } catch {
    await serviceClient.from('shopify_connections').delete().eq('org_id', context.orgId)
    return fail(request, 'privacy_webhooks_failed', context.orgSlug)
  }

  const success = NextResponse.redirect(new URL(`/dashboard?org=${encodeURIComponent(context.orgSlug)}&shopify=connected`, site))
  success.cookies.delete('slotwise_shopify_oauth')
  return success
}
