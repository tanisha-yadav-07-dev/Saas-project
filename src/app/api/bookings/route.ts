import { withTenant } from '@/lib/db';
import { requireRole } from '@/lib/guard';

export const GET = requireRole(['OWNER', 'ADMIN', 'MEMBER'], async (_req, { ctx }) => {
  // RLS narrows MEMBER to assigned bookings; the explicit org filter is defence in depth.
  const rows = await withTenant(ctx, async (c) =>
    (
      await c.query(
        `SELECT id, client_name, client_email, starts_at, status, amount_cents, assigned_member_id, private_notes
           FROM bookings WHERE organization_id = $1 ORDER BY starts_at DESC LIMIT 200`,
        [ctx.orgId],
      )
    ).rows,
  );
  return Response.json({ bookings: rows });
});
