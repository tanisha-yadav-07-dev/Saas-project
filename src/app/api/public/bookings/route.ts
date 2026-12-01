import { z } from 'zod';
import { withTenant } from '@/lib/db';
import { HttpError, orgFromRequest, publicRoute } from '@/lib/guard';
import { PLATFORM_FEE_PERCENT, stripe } from '@/lib/stripe';
import { orgUrl, type Availability } from '@/lib/tenant';

const FREE_TIER_MONTHLY_BOOKINGS = 10;

const Body = z.object({
  clientName: z.string().trim().min(1).max(100),
  clientEmail: z.string().email().toLowerCase(),
  clientPhone: z.string().trim().regex(/^\+[1-9]\d{7,14}$/).optional(),
  smsConsent: z.boolean().default(false),
  startsAt: z.string().datetime(),
  memberId: z.string().uuid().optional(),
}).refine(b => !b.smsConsent || !!b.clientPhone, { message: 'A phone number is required for SMS consent' });

function withinAvailability(d: Date, a: Availability): boolean {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: a.tz, weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(d);
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.find(p => p.type === 'weekday')!.value);
  const hour = Number(parts.find(p => p.type === 'hour')!.value);
  const minute = Number(parts.find(p => p.type === 'minute')!.value);
  return a.weekdays.includes(weekday) && hour * 60 + minute >= a.startHour * 60 && hour * 60 + minute + 30 <= a.endHour * 60;
}

export const POST = publicRoute(async req => {
  const org = await orgFromRequest(req);
  if (!org.stripe_account_id || !org.payouts_enabled) throw new HttpError(409, 'Bookings are not open yet');
  const b = Body.parse(await req.json());
  const start = new Date(b.startsAt);
  if (start <= new Date() || !withinAvailability(start, org.availability)) throw new HttpError(422, 'Selected time is unavailable');

  const url = await withTenant({ orgId: org.id, userId: null, role: 'SYSTEM' }, async c => {
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [org.id]);
    if (org.plan === 'free') {
      const { n } = (await c.query(
        `SELECT count(*)::int AS n FROM bookings
          WHERE organization_id = $1 AND status <> 'canceled' AND created_at >= date_trunc('month', now())`,
        [org.id],
      )).rows[0];
      if (n >= FREE_TIER_MONTHLY_BOOKINGS) throw new HttpError(402, 'This page has reached its monthly booking limit');
    }
    if (b.memberId) {
      const m = await c.query('SELECT 1 FROM memberships WHERE org_id = $1 AND user_id = $2', [org.id, b.memberId]);
      if (!m.rowCount) throw new HttpError(422, 'Unknown member');
    }
    let bookingId: string;
    try {
      bookingId = (await c.query(
        `INSERT INTO bookings (organization_id, assigned_member_id, client_name, client_email, client_phone, sms_consent, sms_consent_at, sms_consent_source, starts_at, amount_cents)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [org.id, b.memberId ?? null, b.clientName, b.clientEmail, b.clientPhone ?? null, b.smsConsent, b.smsConsent ? new Date() : null, b.smsConsent ? 'public_booking_v1' : null, start, org.price_cents],
      )).rows[0].id;
    } catch (e) {
      if (['23505', '23P01'].includes((e as { code?: string }).code ?? '')) throw new HttpError(409, 'That time slot was just taken');
      throw e;
    }
    const metadata = { booking_id: bookingId, org_id: org.id };
    const session = await stripe().checkout.sessions.create(
      {
        mode: 'payment',
        payment_method_types: ['card'],
        customer_email: b.clientEmail,
        line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: org.price_cents, product_data: { name: `Consultation with ${org.name}` } } }],
        payment_intent_data: {
          application_fee_amount: Math.round((org.price_cents * PLATFORM_FEE_PERCENT) / 100),
          transfer_data: { destination: org.stripe_account_id! },
          metadata,
        },
        metadata,
        expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
        success_url: orgUrl(org.slug, '/?booked=1'),
        cancel_url: orgUrl(org.slug, '/'),
      },
      { idempotencyKey: `booking_${bookingId}` },
    );
    await c.query('UPDATE bookings SET stripe_session_id = $1 WHERE id = $2', [session.id, bookingId]);
    return session.url!;
  });
  return Response.json({ url });
});
