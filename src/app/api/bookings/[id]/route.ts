import { after } from 'next/server';
import { z } from 'zod';
import { withTenant } from '@/lib/db';
import { HttpError, requireRole } from '@/lib/guard';
import { stripe } from '@/lib/stripe';
import { bookingPayload, fireWebhook } from '@/lib/webhooks';

type P = { id: string };
const Id = z.string().uuid();
const Body = z.object({ privateNotes: z.string().max(5000) });

// MEMBER is further restricted by RLS to bookings assigned to them.
export const PATCH = requireRole<P>(['OWNER', 'ADMIN', 'MEMBER'], async (req, { ctx }, { id }) => {
  const { privateNotes } = Body.parse(await req.json());
  const updated = await withTenant(ctx, async (c) =>
    (await c.query('UPDATE bookings SET private_notes = $1 WHERE id = $2 AND organization_id = $3 RETURNING id', [privateNotes, Id.parse(id), ctx.orgId])).rowCount,
  );
  if (!updated) throw new HttpError(404, 'Booking not found');
  return Response.json({ ok: true });
});

/** Cancels a booking; paid bookings are refunded and the transfer + platform fee are reversed. */
export const DELETE = requireRole<P>(['OWNER', 'ADMIN', 'MEMBER'], async (_req, { ctx }, { id }) => {
  const booking = await withTenant(ctx, async (c) => {
    const row = (
      await c.query(
        `UPDATE bookings SET status = 'canceled'
          WHERE id = $1 AND organization_id = $2 AND status IN ('pending', 'confirmed') RETURNING *`,
        [Id.parse(id), ctx.orgId],
      )
    ).rows[0];
    if (!row) throw new HttpError(404, 'Booking not found');
    if (row.payment_intent_id) {
      await stripe().refunds.create(
        { payment_intent: row.payment_intent_id, reverse_transfer: true, refund_application_fee: true },
        { idempotencyKey: `refund_${row.id}` },
      );
    }
    return row;
  });
  if (booking.payment_intent_id) after(() => fireWebhook(ctx.orgId, 'booking.canceled', bookingPayload(booking)));
  return Response.json({ ok: true });
});
