import { z } from 'zod';
import { query, withTenant } from '@/lib/db';
import { HttpError, requireRole } from '@/lib/guard';

type P = { userId: string };
const Id = z.string().uuid();
const Body = z.object({ role: z.enum(['ADMIN', 'MEMBER']) });

/** OWNER only: promote/demote between ADMIN and MEMBER. The OWNER row is never touched. */
export const PATCH = requireRole<P>(['OWNER'], async (req, { org }, { userId }) => {
  const { role } = Body.parse(await req.json());
  const r = await query("UPDATE memberships SET role = $1 WHERE org_id = $2 AND user_id = $3 AND role <> 'OWNER'", [role, org.id, Id.parse(userId)]);
  if (!r.rowCount) throw new HttpError(404, 'Member not found');
  return Response.json({ ok: true });
});

/** OWNER/ADMIN: remove MEMBER users only. Their bookings become unassigned. */
export const DELETE = requireRole<P>(['OWNER', 'ADMIN'], async (_req, { ctx }, { userId }) => {
  const id = Id.parse(userId);
  const removed = await withTenant(ctx, async (c) => {
    const r = await c.query("DELETE FROM memberships WHERE org_id = $1 AND user_id = $2 AND role = 'MEMBER'", [ctx.orgId, id]);
    if (r.rowCount) await c.query('UPDATE bookings SET assigned_member_id = NULL WHERE organization_id = $1 AND assigned_member_id = $2', [ctx.orgId, id]);
    return r.rowCount;
  });
  if (!removed) throw new HttpError(404, 'Member not found');
  return Response.json({ ok: true });
});
