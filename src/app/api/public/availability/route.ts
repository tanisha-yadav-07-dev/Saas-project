import { withTenant } from '@/lib/db';
import { HttpError, orgFromRequest, publicRoute } from '@/lib/guard';
import type { Availability } from '@/lib/tenant';

function inHours(date: Date, a: Availability) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: a.tz, weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(date);
  const weekday = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(parts.find(p => p.type === 'weekday')!.value);
  const hour = Number(parts.find(p => p.type === 'hour')!.value);
  const minute = Number(parts.find(p => p.type === 'minute')!.value);
  return a.weekdays.includes(weekday) && hour >= a.startHour && hour * 60 + minute + 30 <= a.endHour * 60;
}

export const GET = publicRoute(async req => {
  const org = await orgFromRequest(req);
  if (!org.stripe_account_id || !org.payouts_enabled) throw new HttpError(409, 'Bookings are not open yet');
  const url = new URL(req.url);
  const from = new Date(url.searchParams.get('from') ?? '');
  const to = new Date(url.searchParams.get('to') ?? '');
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || to <= from || to.getTime() - from.getTime() > 14 * 86400000) {
    throw new HttpError(400, 'Provide a valid date range no longer than 14 days');
  }
  const existing = await withTenant({ orgId: org.id, userId: null, role: 'SYSTEM' }, async c =>
    (await c.query(
      `SELECT starts_at, duration_minutes FROM bookings
        WHERE organization_id = $1 AND status <> 'canceled'
          AND starts_at < $3 AND starts_at + make_interval(mins => duration_minutes) > $2`,
      [org.id, from.toISOString(), to.toISOString()],
    )).rows,
  );
  const slots: string[] = [];
  const step = 30 * 60 * 1000;
  const first = Math.ceil(Math.max(from.getTime(), Date.now() + 60000) / step) * step;
  for (let t = first; t + step <= to.getTime() && slots.length < 400; t += step) {
    const start = new Date(t);
    if (!inHours(start, org.availability)) continue;
    const end = t + step;
    const overlaps = existing.some(b => {
      const bs = new Date(b.starts_at).getTime();
      return t < bs + Number(b.duration_minutes) * 60000 && end > bs;
    });
    if (!overlaps) slots.push(start.toISOString());
  }
  return Response.json({ slots, timezone: org.availability.tz, durationMinutes: 30 });
});
