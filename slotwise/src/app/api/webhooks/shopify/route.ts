import { NextRequest, NextResponse } from 'next/server'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { createAdmin } from '@/lib/server'
import { protectIncoming } from '@/lib/arcjet'
import { getShopifyApiSecret } from '@/lib/integration-secrets'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  const protection = await protectIncoming(request, 'webhook')
  if (!protection.allowed) return NextResponse.json({ error: 'Webhook temporarily unavailable' }, { status: protection.status })
  let secret = ''
  try { secret = getShopifyApiSecret() } catch { return NextResponse.json({ error: 'Webhook not configured' }, { status: 503 }) }
  const signature = request.headers.get('x-shopify-hmac-sha256')
  const shop = request.headers.get('x-shopify-shop-domain')?.toLowerCase()
  const topic = request.headers.get('x-shopify-topic')
  const webhookId = request.headers.get('x-shopify-webhook-id')
  if (!secret || !signature || !shop || !topic || !webhookId) {
    return NextResponse.json({ error: 'Invalid webhook headers' }, { status: 400 })
  }

  if (!/^[a-z0-9][a-z0-9-]*\\.myshopify\\.com$/.test(shop)) {
    return NextResponse.json({ error: 'Invalid shop domain' }, { status: 400 })
  }

  const rawBody = await request.text()
  const digest = createHmac('sha256', secret).update(rawBody, 'utf8').digest('base64')
  const a = Buffer.from(signature)
  const b = Buffer.from(digest)
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 401 })
  }

  const admin = createAdmin()
  const event = await admin.from('shopify_webhook_events').insert({ id: webhookId, shop_domain: shop, topic })
  if (event.error?.code === '23505') return new NextResponse(null, { status: 200 })
  if (event.error) return NextResponse.json({ error: 'Could not record webhook' }, { status: 500 })

  // Slotwise currently stores only the encrypted shop connection, not Shopify customer records.
  // Customer privacy requests therefore have no customer payload to export or erase today.
  if (topic === 'app/uninstalled' || topic === 'shop/redact') {
    const { error } = await admin.from('shopify_connections').delete().eq('shop_domain', shop)
    if (error) {
      await admin.from('shopify_webhook_events').delete().eq('id', webhookId)
      return NextResponse.json({ error: 'Could not process shop deletion' }, { status: 500 })
    }
    if (topic === 'shop/redact') {
      const { error: logError } = await admin.from('shopify_webhook_events').delete().eq('shop_domain', shop)
      if (logError) return NextResponse.json({ error: 'Could not complete shop redaction' }, { status: 500 })
    }
  } else if (!['customers/data_request', 'customers/redact'].includes(topic)) {
    await admin.from('shopify_webhook_events').delete().eq('id', webhookId)
    return NextResponse.json({ error: 'Unsupported webhook topic' }, { status: 400 })
  }

  return new NextResponse(null, { status: 200 })
}
