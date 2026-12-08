import { randomBytes } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/server'
import { signShopifyState } from '@/lib/shopify-crypto'
import { getShopifyApiKey, getShopifyApiSecret } from '@/lib/integration-secrets'

export const runtime = 'nodejs'

const SITE = () => (process.env.SITE_URL ?? '').replace(/\/$/, '')
const SHOP_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/

export async function GET(request: NextRequest) {
  // A cross-site navigation must not initiate an account-linking flow for an authenticated admin.
  const site = SITE()
  const origin = request.headers.get('origin')
  const fetchSite = request.headers.get('sec-fetch-site')
  if ((origin && site && origin !== new URL(site).origin) || (fetchSite && fetchSite !== 'same-origin')) {
    return NextResponse.redirect(new URL('/dashboard?shopify=forbidden', request.url))
  }
  let apiKey = ''
  try { apiKey = getShopifyApiKey(); getShopifyApiSecret() } catch { /* fail closed below */ }
  if (!site || !apiKey) {
    return NextResponse.redirect(new URL('/dashboard?shopify=not_configured', request.url))
  }

  const orgId = request.nextUrl.searchParams.get('org')
  const shop = request.nextUrl.searchParams.get('shop')?.trim().toLowerCase()
  if (!orgId || !shop || !SHOP_PATTERN.test(shop)) {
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

  const payload = Buffer.from(JSON.stringify({
    orgId: org.id,
    orgSlug: org.slug,
    shop,
    userId: user.id,
    expiresAt: Date.now() + 10 * 60 * 1000,
    nonce: randomBytes(24).toString('base64url'),
  })).toString('base64url')
  const state = `${payload}.${signShopifyState(payload)}`
  const scopes = (process.env.SHOPIFY_SCOPES ?? 'read_products,read_orders,read_inventory')
    .split(',').map((scope) => scope.trim()).filter(Boolean).join(',')

  const authorize = new URL(`https://${shop}/admin/oauth/authorize`)
  authorize.searchParams.set('client_id', apiKey)
  authorize.searchParams.set('scope', scopes)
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
