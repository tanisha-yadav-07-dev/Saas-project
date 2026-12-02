import { z } from 'zod';
import { readSession } from '@/lib/auth';
import { query } from '@/lib/db';

const Body = z.object({ action: z.enum(['confirm','decline','cancel']) });
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await readSession();
  if (!userId) return Response.json({ error: 'Sign in to update appointments' }, { status: 401 });
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return Response.json({ error: 'Invalid appointment' }, { status: 400 });
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return Response.json({ error: 'Invalid appointment action' }, { status: 400 });
  const { action } = parsed.data;
  const condition = action === 'confirm' || action === 'decline'
    ? `provider_user_id=$2 AND status='pending'`
    : `requester_user_id=$2 AND status IN ('pending','confirmed')`;
  const status = action === 'confirm' ? 'confirmed' : action === 'decline' ? 'declined' : 'canceled';
  const result = await query(
    `UPDATE appointments SET status=$1,updated_at=now() WHERE id=$2 AND ${condition} RETURNING id,status`,
    [status,id,userId]
  );
  if (!result.rowCount) return Response.json({ error: 'Appointment not found or you are not allowed to take this action' }, { status: 404 });
  return Response.json({ ok: true, appointment: result.rows[0] });
}
