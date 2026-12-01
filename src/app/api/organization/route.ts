import { z } from 'zod';
import { query } from '@/lib/db';
import { HttpError, requireRole } from '@/lib/guard';
import { stripe } from '@/lib/stripe';

const Body = z.object({ confirmSlug: z.string() });

/** OWNER only. Requires typing the subdomain; cancels the subscription, then cascades the delete. */
export const DELETE = requireRole(['OWNER'], async (req, { org }) => {
  if (Body.parse(await req.json()).confirmSlug !== org.slug) throw new HttpError(400, 'Confirmation does not match');
  if (org.stripe_subscription_id) await stripe().subscriptions.cancel(org.stripe_subscription_id);
  await query('DELETE FROM organizations WHERE id = $1', [org.id]);
  return Response.json({ ok: true });
});
