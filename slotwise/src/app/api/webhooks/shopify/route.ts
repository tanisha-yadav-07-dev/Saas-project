import { NextRequest, NextResponse } from 'next/server'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { createAdmin } from '@/lib/server'
import { isAllowedShopDomain } from '@/lib/shopify-crypto'
import { readBoundedText } from '@/lib/request-body'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  const secret = process.env.SHOPIFY_API_SECRET
  const signature = request.headers.get('x-shopify-hmac-sha256')
  const shop = request.headers.get('x-shopify-shop-domain')?.toLowerCase()
  const topic = request.headers.get('x-shopify-topic')
  const webhookId = request.headers.get('x-shopify-webhook-id')
  if (!secret || !signature || !shop || !topic || !webhookId || !/^[A-Za-z0-9+/]{43}=$/.test(signature) || !isAllowedShopDomain(shop)) {
    return NextResponse.json({ error: 'Invalid webhook headers' }, { status: 400 })
  }

  const rawBody = await readBoundedText(request, 1_048_576)
  if (!rawBody) return NextResponse.json({ error: 'Invalid webhook payload' }, { status: 400 })
  const digest = createHmac('sha256', secret).update(rawBody, 'utf8').digest('base64')
  const a = Buffer.from(signature, 'base64')
  const b = Buffer.from(digest, 'base64')
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 401 })
  }

  // This demo only subscribes to app/uninstalled. Unknown signed topics are acknowledged
  // without triggering business logic.
  if (topic !== 'app/uninstalled') return new NextResponse(null, { status: 200 })

  const { data, error } = await createAdmin().rpc('process_shopify_uninstall', {
    p_webhook_id: webhookId,
    p_shop_domain: shop,
    p_topic: topic,
  })
  if (error || !['processed', 'duplicate'].includes(data)) {
    return NextResponse.json({ error: 'Webhook processing is temporarily unavailable' }, { status: 503 })
  }

  return new NextResponse(null, { status: 200 })
}
