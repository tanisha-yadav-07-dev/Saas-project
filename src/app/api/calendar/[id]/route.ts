import { after } from 'next/server';
import { z } from 'zod';
import { withTenant } from '@/lib/db';
import { HttpError, requireRole } from '@/lib/guard';
import { stripe } from '@/lib/stripe';
import { bookingPayload, fireWebhook } from '@/lib/webhooks';
import type { Availability } from '@/lib/tenant';

type P = { id: string };
const Id = z.string().uuid();
const Update = z.object({
  startsAt: z.string().datetime().optional(),
  durationMinutes: z.number().int().min(5).max(480).optional(),
  memberId: z.string().uuid().nullable().optional(),
  status: z.enum(['pending', 'confirmed']).optional(),
}).refine(v => Object.keys(v).length > 0);

function withinHours(date: Date, duration: number, a: Availability) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: a.tz, weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(date);
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.find(p => p.type === 'weekday')!.value);
  const minuteOfDay = Number(parts.find(p => p.type === 'hour')!.value) * 60 + Number(parts.find(p => p.type === 'minute')!.value);
  return a.weekdays.includes(weekday) && minuteOfDay >= a.startHour * 60 && minuteOfDay + duration <= a.endHour * 60;
}

export const PATCH = requireRole<P>(['OWNER', 'ADMIN'], async (req, { org, ctx }, { id }) => {
  const b = Update.parse(await req.json());
  const current = await withTenant(ctx, async c => (await c.query(
    'SELECT starts_at, duration_minutes FROM bookings WHERE id = $1 AND organization_id = $2 AND status <> $3',
    [Id.parse(id), org.id, 'canceled'],
  )).rows[0]);
  if (!current) throw new HttpError(404, 'Booking not found');
  const nextStart = b.startsAt ? new Date(b.startsAt) : new Date(current.starts_at);
  const nextDuration = b.durationMinutes ?? Number(current.duration_minutes);
  if ((b.startsAt || b.durationMinutes) && (nextStart <= new Date() || !withinHours(nextStart, nextDuration, org.availability))) {
    throw new HttpError(422, 'The updated time is outside configured availability');
  }
  if (b.memberId) {
    const member = await withTenant(ctx, c => c.query('SELECT 1 FROM memberships WHERE org_id = $1 AND user_id = $2', [org.id, b.memberId]));
    if (!member.rowCount) throw new HttpError(422, 'Unknown team member');
  }
  const fields: string[] = [];
  const values: unknown[] = [];
  if (b.startsAt) { values.push(b.startsAt); fields.push(`starts_at = $${values.length}`); }
  if (b.durationMinutes) { values.push(b.durationMinutes); fields.push(`duration_minutes = $${values.length}`); }
  if (b.memberId !== undefined) { values.push(b.memberId); fields.push(`assigned_member_id = $${values.length}`); }
  if (b.status) { values.push(b.status); fields.push(`status = $${values.length}`); }
  values.push(Id.parse(id), org.id);
  try {
    const result = await withTenant(ctx, c => c.query(
      `UPDATE bookings SET ${fields.join(', ')} WHERE id = $${values.length - 1} AND organization_id = $${values.length} AND status <> 'canceled'
       RETURNING id, starts_at, duration_minutes, status, assigned_member_id`, values,
    ));
    if (!result.rowCount) throw new HttpError(404, 'Booking not found');
    return Response.json({ event: result.rows[0] });
  } catch (e) {
    if (['23P01', '23505'].includes((e as { code?: string }).code ?? '')) throw new HttpError(409, 'That time overlaps an existing booking');
    throw e;
  }
});

export const DELETE = requireRole<P>(['OWNER', 'ADMIN'], async (_req, { org, ctx }, { id }) => {
  const booking = await withTenant(ctx, async c => {
    const row = (await c.query(
      `UPDATE bookings SET status = 'canceled'
        WHERE id = $1 AND organization_id = $2 AND status IN ('pending', 'confirmed') RETURNING *`,
      [Id.parse(id), org.id],
    )).rows[0];
    if (!row) throw new HttpError(404, 'Booking not found');
    return row;
  });
  if (booking.payment_intent_id) {
    await stripe().refunds.create(
      { payment_intent: booking.payment_intent_id, reverse_transfer: true, refund_application_fee: true },
      { idempotencyKey: `calendar_cancel_refund_${booking.id}` },
    );
  }
  after(() => fireWebhook(org.id, 'booking.canceled', bookingPayload(booking)));
  return Response.json({ ok: true });
});
