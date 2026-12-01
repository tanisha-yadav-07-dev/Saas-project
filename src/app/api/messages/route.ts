import { z } from 'zod';
import { withTenant } from '@/lib/db';
import { HttpError, requireRole } from '@/lib/guard';
import { sendEmail, sendSms } from '@/lib/providers';
import { enforceRateLimit } from '@/lib/rate-limit';

const Body = z.object({
  bookingId: z.string().uuid(),
  channel: z.enum(['email', 'sms']),
  subject: z.string().trim().min(1).max(160).optional(),
  body: z.string().trim().min(1).max(5000),
});

/** Sends and audits a tenant-scoped outbound client message. SMS requires recorded consent. */
export const POST = requireRole(['OWNER', 'ADMIN', 'MEMBER'], async (req, { ctx }) => {
  const b = Body.parse(await req.json());
  const hourlyLimit = Number(process.env.OUTBOUND_MESSAGES_PER_HOUR_PER_ORG ?? 30);
  if (!Number.isInteger(hourlyLimit) || hourlyLimit < 1 || hourlyLimit > 2000) throw new Error('Message rate limit configuration is invalid');
  await enforceRateLimit(req, 'outbound-message:' + b.channel + ':' + ctx.orgId, hourlyLimit, 3600, ctx.orgId);
  const booking = await withTenant(ctx, async c => (await c.query(
    'SELECT id, client_email, client_phone, sms_consent FROM bookings WHERE id = $1 AND organization_id = $2',
    [b.bookingId, ctx.orgId],
  )).rows[0]);
  if (!booking) throw new HttpError(404, 'Booking not found');
  const recipient = b.channel === 'email' ? booking.client_email : booking.client_phone;
  if (!recipient) throw new HttpError(422, b.channel === 'sms' ? 'This booking has no phone number' : 'This booking has no email address');
  if (b.channel === 'sms' && !booking.sms_consent) throw new HttpError(403, 'SMS consent has not been recorded for this client');
  const subject = b.channel === 'email' ? (b.subject ?? 'A message about your booking') : null;
  const message = await withTenant(ctx, async c => (await c.query(
    `INSERT INTO messages (organization_id, booking_id, channel, recipient, subject, body, status)
     VALUES ($1,$2,$3,$4,$5,$6,'queued') RETURNING id`,
    [ctx.orgId, booking.id, b.channel, recipient, subject, b.body],
  )).rows[0]);
  try {
    const sent = b.channel === 'email'
      ? await sendEmail({ to: recipient, subject: subject!, text: b.body })
      : await sendSms({ to: recipient, body: b.body });
    await withTenant(ctx, c => c.query(
      "UPDATE messages SET status = 'sent', provider_message_id = $1 WHERE id = $2 AND organization_id = $3",
      [sent.id, message.id, ctx.orgId],
    ));
    return Response.json({ ok: true, messageId: message.id, providerMessageId: sent.id });
  } catch (e) {
    await withTenant(ctx, c => c.query(
      "UPDATE messages SET status = 'failed', error_code = $1 WHERE id = $2 AND organization_id = $3",
      [((e as Error).message || 'delivery_failed').slice(0, 120), message.id, ctx.orgId],
    ));
    throw new HttpError(502, 'Message provider could not deliver the message. The attempt has been recorded.');
  }
});

export const GET = requireRole(['OWNER', 'ADMIN', 'MEMBER'], async (req, { ctx }) => {
  const bookingId = new URL(req.url).searchParams.get('bookingId');
  if (!bookingId || !z.string().uuid().safeParse(bookingId).success) throw new HttpError(400, 'A valid bookingId is required');
  const rows = await withTenant(ctx, async c => (await c.query(
    `SELECT id, booking_id, channel, direction, recipient, subject, body, status, created_at
       FROM messages WHERE organization_id = $1 AND booking_id = $2 ORDER BY created_at DESC LIMIT 100`,
    [ctx.orgId, bookingId],
  )).rows);
  return Response.json({ messages: rows });
});
