import { withTenant } from './db';
import { sendEmail } from './providers';

/** Best-effort confirmation email after Stripe has confirmed payment. Failures are audited, not lost. */
export async function notifyBookingConfirmed(orgId: string, booking: Record<string, any>) {
  const subject = 'Your booking is confirmed';
  const body = `Hello ${booking.client_name},

Your booking is confirmed.

Date and time: ${new Date(booking.starts_at).toISOString()}
Duration: ${booking.duration_minutes ?? 30} minutes

Thank you.`;
  const message = await withTenant({ orgId, userId: null, role: 'SYSTEM' }, async c => (await c.query(
    `INSERT INTO messages (organization_id, booking_id, channel, recipient, subject, body, status)
     VALUES ($1,$2,'email',$3,$4,$5,'queued') RETURNING id`,
    [orgId, booking.id, booking.client_email, subject, body],
  )).rows[0]);
  try {
    const sent = await sendEmail({ to: booking.client_email, subject, text: body });
    await withTenant({ orgId, userId: null, role: 'SYSTEM' }, c => c.query(
      "UPDATE messages SET status = 'sent', provider_message_id = $1 WHERE id = $2",
      [sent.id, message.id],
    ));
  } catch (e) {
    await withTenant({ orgId, userId: null, role: 'SYSTEM' }, c => c.query(
      "UPDATE messages SET status = 'failed', error_code = $1 WHERE id = $2",
      [((e as Error).message || 'email_delivery_failed').slice(0, 120), message.id],
    ));
    console.error('booking confirmation email failed', { orgId, bookingId: booking.id });
  }
}
