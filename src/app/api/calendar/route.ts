import { z } from 'zod';
import { withTenant } from '@/lib/db';
import { HttpError, requireRole } from '@/lib/guard';
import { type Availability } from '@/lib/tenant';

const Create = z.object({
  clientName: z.string().trim().min(1).max(100),
  clientEmail: z.string().email().toLowerCase(),
  clientPhone: z.string().trim().regex(/^\+[1-9]\d{7,14}$/).optional(),
  smsConsent: z.boolean().default(false),
  startsAt: z.string().datetime(),
  durationMinutes: z.number().int().min(5).max(480).default(30),
  memberId: z.string().uuid().optional(),
  privateNotes: z.string().max(5000).optional(),
}).refine(b => !b.smsConsent || !!b.clientPhone, { message: 'A phone number is required for SMS consent' });

function insideHours(date: Date, durationMinutes: number, a: Availability) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: a.tz, weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(date);
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.find(p => p.type === 'weekday')!.value);
  const hour = Number(parts.find(p => p.type === 'hour')!.value);
  const minute = Number(parts.find(p => p.type === 'minute')!.value);
  const start = hour * 60 + minute;
  return a.weekdays.includes(weekday) && start >= a.startHour * 60 && start + durationMinutes <= a.endHour * 60;
}

export const GET = requireRole(['OWNER', 'ADMIN', 'MEMBER'], async (req, { org, ctx }) => {
  const url = new URL(req.url);
  const from = new Date(url.searchParams.get('from') ?? '');
  const to = new Date(url.searchParams.get('to') ?? '');
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || to <= from || to.getTime() - from.getTime() > 31 * 86400000) {
    throw new HttpError(400, 'Provide a valid date range no longer than 31 days');
  }
  const rows = await withTenant(ctx, async c => (await c.query(
    `SELECT id, client_name, client_email, client_phone, starts_at, duration_minutes, status, amount_cents, assigned_member_id, private_notes
       FROM bookings WHERE organization_id = $1 AND starts_at < $3
         AND starts_at + make_interval(mins => duration_minutes) > $2
       ORDER BY starts_at ASC`, [org.id, from.toISOString(), to.toISOString()],
  )).rows);
  return Response.json({ events: rows, timezone: org.availability.tz });
});

export const POST = requireRole(['OWNER', 'ADMIN'], async (req, { org, ctx }) => {
  const b = Create.parse(await req.json());
  const start = new Date(b.startsAt);
  if (start <= new Date() || !insideHours(start, b.durationMinutes, org.availability)) throw new HttpError(422, 'The selected time is outside configured availability');
  const result = await withTenant(ctx, async c => {
    if (b.memberId) {
      const member = await c.query('SELECT 1 FROM memberships WHERE org_id = $1 AND user_id = $2', [org.id, b.memberId]);
      if (!member.rowCount) throw new HttpError(422, 'Unknown team member');
    }
    try {
      return (await c.query(
        `INSERT INTO bookings (organization_id, assigned_member_id, client_name, client_email, client_phone, sms_consent, sms_consent_at, sms_consent_source, starts_at, duration_minutes, amount_cents, status, private_notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'confirmed',$12)
         RETURNING id, client_name, client_email, client_phone, starts_at, duration_minutes, status, assigned_member_id`,
        [org.id, b.memberId ?? null, b.clientName, b.clientEmail, b.clientPhone ?? null, b.smsConsent, b.smsConsent ? new Date() : null, b.smsConsent ? 'internal_booking_v1' : null, start, b.durationMinutes, org.price_cents, b.privateNotes ?? null],
      )).rows[0];
    } catch (e) {
      if (['23P01', '23505'].includes((e as { code?: string }).code ?? '')) throw new HttpError(409, 'That time overlaps an existing booking');
      throw e;
    }
  });
  return Response.json({ event: result }, { status: 201 });
});
