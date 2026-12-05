import type Stripe from 'stripe'
import { createAdmin, getStripe } from '@/lib/server'
import { readBoundedText } from '@/lib/request-body'

export const runtime = 'nodejs'

// Stripe subscription state -> our 3 states. The browser can never write these: the table has no client privileges.
const STATUS: Record<string, 'active' | 'past_due' | 'canceled'> = {
  active: 'active', trialing: 'active', past_due: 'past_due', unpaid: 'past_due', paused: 'past_due',
  canceled: 'canceled', incomplete_expired: 'canceled',
}

async function must(q: PromiseLike<{ error: { message: string } | null }>) {
  const { error } = await q
  if (error) throw new Error(error.message)
}

export async function POST(req: Request) {
  // 1. Authenticate the sender: HMAC over the RAW body with the endpoint secret.
  const sig = req.headers.get('stripe-signature')
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET
  if (!sig || !webhookSecret) return new Response('invalid webhook configuration', { status: 400 })
  const rawBody = await readBoundedText(req, 1_048_576)
  if (!rawBody) return new Response('invalid payload', { status: 400 })
  let event: Stripe.Event
  try {
    event = getStripe().webhooks.constructEvent(rawBody, sig, webhookSecret)
  } catch {
    return new Response('invalid signature', { status: 400 })
  }

  // 2. Idempotency: each event id is processed once.
  const db = createAdmin() // 3. Only now do we use the service role to write.
  const seen = await db.from('stripe_events').insert({ id: event.id })
  if (seen.error?.code === '23505') return Response.json({ duplicate: true })
  if (seen.error) return new Response('db error', { status: 500 })

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const s = event.data.object as Stripe.Checkout.Session
        if (s.mode === 'payment' && s.payment_status === 'paid' && s.metadata?.order_id) {
          const { data: order, error: orderError } = await db.from('orders')
            .select('id, status, stripe_session_id, total_cents, currency')
            .eq('id', s.metadata.order_id)
            .maybeSingle()
          if (orderError) throw new Error('Order lookup failed')
          // Bind the signed Stripe event to the exact session created for this pending order.
          // Validate both amount and currency before changing financial state.
          const validOrder = order &&
            order.status === 'pending' &&
            order.stripe_session_id === s.id &&
            order.total_cents === s.amount_total &&
            order.currency.trim().toLowerCase() === (s.currency ?? '').toLowerCase()
          if (validOrder) {
            const pi = typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id ?? null
            await must(db.from('orders').update({ status: 'paid', stripe_payment_intent: pi })
              .eq('id', order.id).eq('status', 'pending').eq('stripe_session_id', s.id))
          }
        }
        break
      }
      case 'checkout.session.expired': {
        const s = event.data.object as Stripe.Checkout.Session
        if (s.metadata?.order_id) await must(db.rpc('cancel_pending_order', { p_order: s.metadata.order_id }))
        break
      }
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        const sub = event.data.object as Stripe.Subscription
        const orgId = sub.metadata?.org_id
        const status = event.type === 'customer.subscription.deleted' ? 'canceled' : STATUS[sub.status]
        if (!orgId || !status) break
        const price = sub.items.data[0]?.price.id
        const plan = price === process.env.STRIPE_PRICE_ENTERPRISE ? 'enterprise' : price === process.env.STRIPE_PRICE_PRO ? 'pro' : undefined
        await must(db.from('subscriptions').update({
          status, ...(plan && { plan }),
          stripe_subscription_id: sub.id,
          stripe_customer_id: typeof sub.customer === 'string' ? sub.customer : sub.customer.id,
          updated_at: new Date().toISOString(),
        }).eq('org_id', orgId))
        break
      }
    }
  } catch {
    await db.from('stripe_events').delete().eq('id', event.id) // let Stripe retry
    return new Response('handler error', { status: 500 })
  }
  return Response.json({ received: true })
}
