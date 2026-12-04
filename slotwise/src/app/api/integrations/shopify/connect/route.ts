import { randomBytes } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { createAdmin, createClient } from '@/lib/server'
import { allowedShopifyScopes, hashShopifyNonce, isAllowedShopDomain, signShopifyState } from '@/lib/shopify-crypto'

export const runtime = 'nodejs'

const SITE = () => (process.env.SITE_URL ?? '').replace(/\/$/, '')
const SHOP_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/

export async function GET(request: NextRequest) {
  const site = SITE()
  const apiKey = process.env.SHOPIFY_API_KEY
  const apiSecret = process.env.SHOPIFY_API_SECRET
  if (!site || !apiKey || !apiSecret) {
    return NextResponse.redirect(new URL('/dashboard?shopify=not_configured', request.url))
  }

  const orgId = request.nextUrl.searchParams.get('org')
  const shop = request.nextUrl.searchParams.get('shop')?.trim().toLowerCase()
  if (!orgId || !shop || !SHOP_PATTERN.test(shop) || !isAllowedShopDomain(shop)) {
    return NextResponse.redirect(new URL('/dashboard?shopify=invalid_store', request.url))
  }

  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return NextResponse.redirect(new URL('/login?next=%2Fdashboard', request.url))

  const { data: membership } = await sb.from('org_members').select('role').eq('org_id', orgId).eq('user_id', user.id).maybeSingle()
  if (!membership || !['owner', 'admin'].includes(membership.role)) {
    return NextResponse.redirect(new URL('/dashboard?shopify=forbidden', request.url))
  }

  const { data: org } = await sb.from('organizations').select('id,slug').eq('id', orgId).maybeSingle()
  if (!org) return NextResponse.redirect(new URL('/dashboard?shopify=invalid_store', request.url))

  let scopes: string[]
  try { scopes = allowedShopifyScopes() } catch {
    return NextResponse.redirect(new URL('/dashboard?shopify=invalid_scopes', request.url))
  }

  const nonce = randomBytes(24).toString('base64url')
  const payload = Buffer.from(JSON.stringify({
    orgId: org.id,
    orgSlug: org.slug,
    userId: user.id,
    expiresAt: Date.now() + 10 * 60 * 1000,
    nonce,
  })).toString('base64url')
  const state = `${payload}.${signShopifyState(payload)}`
  const admin = createAdmin()
  const { error: cleanupError } = await admin.from('shopify_oauth_states').delete().lt('expires_at', new Date().toISOString())
  if (cleanupError) return NextResponse.redirect(new URL('/dashboard?shopify=temporarily_unavailable', request.url))
  const { error: stateError } = await admin.from('shopify_oauth_states').insert({
    nonce_hash: hashShopifyNonce(nonce),
    org_id: org.id,
    user_id: user.id,
    shop_domain: shop,
    expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  })
  if (stateError) return NextResponse.redirect(new URL('/dashboard?shopify=temporarily_unavailable', request.url))
  const scopeParam = scopes.join(',')

  const authorize = new URL(`https://${shop}/admin/oauth/authorize`)
  authorize.searchParams.set('client_id', apiKey)
  authorize.searchParams.set('scope', scopeParam)
  authorize.searchParams.set('redirect_uri', `${site}/api/integrations/shopify/callback`)
  authorize.searchParams.set('state', state)

  const response = NextResponse.redirect(authorize)
  response.cookies.set('slotwise_shopify_oauth', state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/integrations/shopify',
    maxAge: 10 * 60,
  })
  return response
}
