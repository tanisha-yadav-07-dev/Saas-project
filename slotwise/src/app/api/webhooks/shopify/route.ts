import { NextRequest, NextResponse } from 'next/server'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { createAdmin } from '@/lib/server'
import { readBoundedText } from '@/lib/request-body'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  const secret = process.env.SHOPIFY_API_SECRET
  const signature = request.headers.get('x-shopify-hmac-sha256')
  const shop = request.headers.get('x-shopify-shop-domain')?.toLowerCase()
  const topic = request.headers.get('x-shopify-topic')
  const webhookId = request.headers.get('x-shopify-webhook-id')
  if (!secret || !signature || !shop || !topic || !webhookId || !/^[A-Za-z0-9+/]{43}=$/.test(signature) || !/^[a-z0-9][a-z0-9-]*\\.myshopify\\.com$/.test(shop)) {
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

  const admin = createAdmin()
  const { error: receiptError } = await admin.from('shopify_webhook_events').insert({
    webhook_id: webhookId,
    shop_domain: shop,
    topic,
  })
  if (receiptError?.code === '23505') return new NextResponse(null, { status: 200 })
  if (receiptError) return NextResponse.json({ error: 'Webhook processing is temporarily unavailable' }, { status: 503 })

  const { error } = await admin.from('shopify_connections').delete().eq('shop_domain', shop)
  if (error) {
    // Remove the receipt so Shopify's retry can safely process the event.
    await admin.from('shopify_webhook_events').delete().eq('webhook_id', webhookId)
    return NextResponse.json({ error: 'Webhook processing is temporarily unavailable' }, { status: 503 })
  }

  return new NextResponse(null, { status: 200 })
}
