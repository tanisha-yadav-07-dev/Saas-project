import { NextRequest, NextResponse } from 'next/server'
import { createHmac } from 'node:crypto'
import { createClient, createAdmin } from '@/lib/server'
import { allowedShopifyScopes, encryptShopifyToken, hashShopifyNonce, isAllowedShopDomain, safeEqual, signShopifyState } from '@/lib/shopify-crypto'

export const runtime = 'nodejs'

type OAuthState = { orgId: string; orgSlug: string; userId: string; expiresAt: number; nonce: string }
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
  if (!received || !process.env.SHOPIFY_API_SECRET) return false
  const message = [...params.entries()]
    .filter(([key]) => key !== 'hmac' && key !== 'signature')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join('&')
  const expected = createHmac('sha256', process.env.SHOPIFY_API_SECRET).update(message).digest('hex')
  return safeEqual(received, expected)
}


function fail(request: NextRequest, code: string, slug?: string) {
  const url = new URL('/dashboard', SITE() || request.url)
  if (slug) url.searchParams.set('org', slug)
  url.searchParams.set('shopify', code)
  const response = NextResponse.redirect(url)
  response.cookies.set('slotwise_shopify_oauth', '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/api/integrations/shopify', maxAge: 0 })
  return response
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const shop = params.get('shop')?.toLowerCase() ?? ''
  const code = params.get('code')
  const state = params.get('state') ?? ''
  if (!SHOP_PATTERN.test(shop) || !isAllowedShopDomain(shop) || !code || code.length > 1024 || !state || state.length > 4096 || !validCallbackHmac(params)) return fail(request, 'verification_failed')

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
  if (!context.orgId || !context.userId || !context.orgSlug || !context.nonce || context.expiresAt <= Date.now()) {
    return fail(request, 'state_expired', context.orgSlug)
  }

  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user || user.id !== context.userId) return fail(request, 'session_changed', context.orgSlug)
  const { data: membership } = await sb.from('org_members').select('role').eq('org_id', context.orgId).eq('user_id', user.id).maybeSingle()
  if (!membership || !['owner', 'admin'].includes(membership.role)) return fail(request, 'forbidden', context.orgSlug)

  const { data: consumedState, error: consumeError } = await createAdmin()
    .from('shopify_oauth_states')
    .update({ consumed_at: new Date().toISOString() })
    .eq('nonce_hash', hashShopifyNonce(context.nonce))
    .eq('org_id', context.orgId)
    .eq('user_id', user.id)
    .eq('shop_domain', shop)
    .is('consumed_at', null)
    .gt('expires_at', new Date().toISOString())
    .select('nonce_hash')
    .maybeSingle()
  if (consumeError || !consumedState) return fail(request, 'state_replayed', context.orgSlug)

  const apiKey = process.env.SHOPIFY_API_KEY
  const apiSecret = process.env.SHOPIFY_API_SECRET
  const site = SITE()
  if (!apiKey || !apiSecret || !site || !process.env.SHOPIFY_TOKEN_ENCRYPTION_KEY) {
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
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) return fail(request, 'token_exchange_failed', context.orgSlug)
    token = await response.json() as TokenResponse
  } catch {
    return fail(request, 'token_exchange_failed', context.orgSlug)
  }

  let requestedScopes: string[]
  try { requestedScopes = allowedShopifyScopes() } catch {
    return fail(request, 'invalid_scopes', context.orgSlug)
  }
  const grantedScopes = (token.scope ?? '').split(',').map((scope) => scope.trim()).filter(Boolean)
  if (!token.access_token?.startsWith('shpat_') || !token.refresh_token?.startsWith('shprt_') || !token.expires_in || !token.refresh_token_expires_in ||
      requestedScopes.some((scope) => !grantedScopes.includes(scope)) ||
      grantedScopes.some((scope) => !requestedScopes.includes(scope))) {
    return fail(request, 'token_response_invalid', context.orgSlug)
  }

  const admin = createAdmin()
  const { error } = await admin.from('shopify_connections').upsert({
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

  // Ensure an uninstall webhook is registered; do not silently claim success if Shopify rejects it.
  try {
    const endpoint = `https://${shop}/admin/api/${process.env.SHOPIFY_API_VERSION ?? '2026-10'}/graphql.json`
    const headers = { 'content-type': 'application/json', 'X-Shopify-Access-Token': token.access_token }
    const existingResponse = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        query: 'query { webhookSubscriptions(first: 10, topics: APP_UNINSTALLED) { edges { node { id uri } } } }',
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })
    if (!existingResponse.ok) throw new Error('Shopify webhook lookup failed')
    const existingData = await existingResponse.json() as {
      data?: { webhookSubscriptions?: { edges?: Array<{ node: { id: string; uri: string } }> } }
      errors?: unknown[]
    }
    if (existingData.errors?.length) throw new Error('Shopify webhook lookup failed')
    const callbackUrl = `${site}/api/webhooks/shopify`
    const exists = existingData.data?.webhookSubscriptions?.edges?.some((edge) => edge.node.uri === callbackUrl)
    if (!exists) {
      const createResponse = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          query: 'mutation CreateUninstallWebhook($topic: WebhookSubscriptionTopic!, $webhookSubscription: WebhookSubscriptionInput!) { webhookSubscriptionCreate(topic: $topic, webhookSubscription: $webhookSubscription) { userErrors { field message } webhookSubscription { id } } }',
          variables: {
            topic: 'APP_UNINSTALLED',
            webhookSubscription: { uri: callbackUrl, format: 'JSON' },
          },
        }),
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      })
      if (!createResponse.ok) throw new Error('Shopify webhook registration failed')
      const created = await createResponse.json() as {
        data?: { webhookSubscriptionCreate?: { userErrors?: Array<{ message: string }>; webhookSubscription?: { id: string } | null } }
      }
      const result = created.data?.webhookSubscriptionCreate
      if (!result?.webhookSubscription?.id || result.userErrors?.length) throw new Error('Shopify webhook registration failed')
    }
  } catch {
    await admin.from('shopify_connections').delete().eq('org_id', context.orgId)
    return fail(request, 'webhook_setup_failed', context.orgSlug)
  }

  return fail(request, 'connected', context.orgSlug)
}
