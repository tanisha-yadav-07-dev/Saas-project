import { z } from 'zod';
import { withTenant } from '@/lib/db';
import { requireRole } from '@/lib/guard';

const Query = z.object({
  q: z.string().trim().max(120).default(''),
  status: z.enum(['pending', 'confirmed', 'canceled']).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

/** Tenant-scoped booking search. RLS further restricts MEMBER results to assigned bookings. */
export const GET = requireRole(['OWNER', 'ADMIN', 'MEMBER'], async (req, { ctx }) => {
  const parsed = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return Response.json({ error: 'Invalid search filters' }, { status: 400 });
  const f = parsed.data;
  const values: unknown[] = [ctx.orgId];
  const where = ['organization_id = $1'];
  if (f.q) {
    values.push(`%${f.q.replace(/[\\%_]/g, '\\$&')}%`);
    where.push(`(client_name ILIKE $2 ESCAPE '\\\\' OR client_email ILIKE $2 ESCAPE '\\\\')`);
  }
  if (f.status) { values.push(f.status); where.push(`status = $${values.length}`); }
  if (f.from) { values.push(f.from); where.push(`starts_at >= $${values.length}`); }
  if (f.to) { values.push(f.to); where.push(`starts_at < $${values.length}`); }
  const count = await withTenant(ctx, async (c) =>
    (await c.query(`SELECT count(*)::int AS total FROM bookings WHERE ${where.join(' AND ')}`, values)).rows[0].total as number,
  );
  values.push(f.limit, (f.page - 1) * f.limit);
  const rows = await withTenant(ctx, async (c) =>
    (await c.query(
      `SELECT id, client_name, client_email, client_phone, starts_at, duration_minutes, status, amount_cents, assigned_member_id
         FROM bookings WHERE ${where.join(' AND ')} ORDER BY starts_at DESC LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    )).rows,
  );
  return Response.json({ bookings: rows, page: f.page, limit: f.limit, total: count });
});
