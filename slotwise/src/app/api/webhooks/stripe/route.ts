import type Stripe from 'stripe'
import { createAdmin, getStripe } from '@/lib/server'
import { protectApiRequest } from '@/lib/arcjet'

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
  const rejection = await protectApiRequest(req, 'webhook')
  if (rejection) return rejection
  // 1. Authenticate the sender: HMAC over the RAW body with the endpoint secret.
  const sig = req.headers.get('stripe-signature')
  if (!sig) return new Response('missing signature', { status: 400 })
  let event: Stripe.Event
  try {
    event = getStripe().webhooks.constructEvent(await req.text(), sig, process.env.STRIPE_WEBHOOK_SECRET!)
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
          const pi = typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id ?? null
          await must(db.from('orders').update({ status: 'paid', stripe_payment_intent: pi })
            .eq('id', s.metadata.order_id).eq('status', 'pending').eq('total_cents', s.amount_total ?? -1)) // amount must match our DB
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
        // Both demo tiers intentionally share the same $5 test Price. The plan is\n        // carried in Stripe subscription metadata set by the authenticated server action.\n        // Require the shared configured price to match before accepting that tier.\n        const requestedPlan = sub.metadata?.plan\n        const plan = (requestedPlan === 'pro' || requestedPlan === 'enterprise') &&\n          price === process.env.STRIPE_PRICE_ID_PRO ? requestedPlan : undefined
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
