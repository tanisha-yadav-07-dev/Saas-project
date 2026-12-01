import { z } from 'zod';
import { query } from '@/lib/db';
import { env } from '@/lib/env';
import { HttpError, requireRole } from '@/lib/guard';
import { stripe } from '@/lib/stripe';
import { orgUrl } from '@/lib/tenant';

const Body = z.object({ action: z.enum(['upgrade', 'manage']) });

/** OWNER only. `manage` opens the Stripe billing portal (downgrade / cancel / payment method). */
export const POST = requireRole(['OWNER'], async (req, { org }) => {
  const { action } = Body.parse(await req.json());
  let customer = org.stripe_customer_id;
  if (!customer) {
    customer = (await stripe().customers.create({ name: org.name, metadata: { org_id: org.id } }, { idempotencyKey: `cus_${org.id}` })).id;
    await query('UPDATE organizations SET stripe_customer_id = $1 WHERE id = $2 AND stripe_customer_id IS NULL', [customer, org.id]);
  }
  const back = orgUrl(org.slug, '/dashboard');
  if (action === 'manage') {
    return Response.json({ url: (await stripe().billingPortal.sessions.create({ customer, return_url: back })).url });
  }
  if (org.plan === 'pro') throw new HttpError(409, 'Already on Pro');
  const session = await stripe().checkout.sessions.create({
    mode: 'subscription',
    customer,
    line_items: [
      { price: env('STRIPE_PRICE_PRO'), quantity: 1 },
      { price: env('STRIPE_PRICE_SMS') }, // metered, $0.25 per SMS reminder
      { price: env('STRIPE_PRICE_AI') }, // metered, $0.25 per AI summary
    ],
    success_url: back,
    cancel_url: back,
  });
  return Response.json({ url: session.url });
});
