import { after } from 'next/server';
import type Stripe from 'stripe';
import { query, withTenant } from '@/lib/db';
import { env } from '@/lib/env';
import { stripe } from '@/lib/stripe';
import { bookingPayload, fireWebhook } from '@/lib/webhooks';
import { notifyBookingConfirmed } from '@/lib/notifications';

const asId = (v: string | { id: string } | null) => (typeof v === 'string' ? v : (v?.id ?? null));

async function handle(event: Stripe.Event) {
  switch (event.type) {
    case 'checkout.session.completed': {
      const s = event.data.object;
      const { booking_id, org_id } = s.metadata ?? {};
      if (s.mode !== 'payment' || s.payment_status !== 'paid' || !booking_id || !org_id) return;
      const booking = await withTenant({ orgId: org_id, userId: null, role: 'SYSTEM' }, async (c) =>
        (
          await c.query(
            `UPDATE bookings SET status = 'confirmed', payment_intent_id = $1
              WHERE id = $2 AND organization_id = $3 AND status = 'pending' AND amount_cents = $4 RETURNING *`,
            [asId(s.payment_intent), booking_id, org_id, s.amount_total],
          )
        ).rows[0],
      );
      if (booking) after(async () => {\n        await fireWebhook(org_id, 'booking.created', bookingPayload(booking));\n        await notifyBookingConfirmed(org_id, booking);\n      }); // only on first transition
      return;
    }
    case 'checkout.session.expired': {
      const { booking_id, org_id } = event.data.object.metadata ?? {};
      if (!booking_id || !org_id) return;
      await withTenant({ orgId: org_id, userId: null, role: 'SYSTEM' }, (c) =>
        c.query("UPDATE bookings SET status = 'canceled' WHERE id = $1 AND organization_id = $2 AND status = 'pending'", [booking_id, org_id]),
      );
      return;
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const sub = event.data.object;
      const active = event.type !== 'customer.subscription.deleted' && ['active', 'trialing', 'past_due'].includes(sub.status);
      await query('UPDATE organizations SET plan = $1, stripe_subscription_id = $2 WHERE stripe_customer_id = $3', [
        active ? 'pro' : 'free',
        active ? sub.id : null,
        asId(sub.customer),
      ]);
      return;
    }
    case 'account.updated': {
      const a = event.data.object;
      await query('UPDATE organizations SET payouts_enabled = $1 WHERE stripe_account_id = $2', [a.details_submitted && a.payouts_enabled, a.id]);
      return;
    }
  }
}

export async function POST(req: Request) {
  const signature = req.headers.get('stripe-signature') ?? '';
  const body = await req.text(); // raw body is required for signature verification
  let event: Stripe.Event | undefined;
  // One endpoint for platform events, one for Connect (connected-account) events: separate signing secrets.
  for (const secret of [env('STRIPE_WEBHOOK_SECRET'), env('STRIPE_CONNECT_WEBHOOK_SECRET')]) {
    try {
      event = stripe().webhooks.constructEvent(body, signature, secret);
      break;
    } catch {}
  }
  if (!event) return new Response('Invalid signature', { status: 400 });
  try {
    await handle(event);
  } catch (e) {
    console.error('stripe webhook failed', event.id, e);
    return new Response('Handler error', { status: 500 }); // Stripe will retry; handlers are idempotent
  }
  return Response.json({ received: true });
}
