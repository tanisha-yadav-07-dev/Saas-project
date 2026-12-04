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
  if (!secret || !signature || !shop || !topic || !webhookId) {
    return NextResponse.json({ error: 'Invalid webhook headers' }, { status: 400 })
  }

  const rawBody = await readBoundedText(request, 1_048_576)
  if (!rawBody) return NextResponse.json({ error: 'Invalid webhook payload' }, { status: 400 })
  const digest = createHmac('sha256', secret).update(rawBody, 'utf8').digest('base64')
  const a = Buffer.from(signature)
  const b = Buffer.from(digest)
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 401 })
  }

  if (topic === 'app/uninstalled') {
    const admin = createAdmin()
    const { error } = await admin.from('shopify_connections').delete().eq('shop_domain', shop)
    if (error) return NextResponse.json({ error: 'Could not process uninstall' }, { status: 500 })
  }

  return new NextResponse(null, { status: 200 })
}
