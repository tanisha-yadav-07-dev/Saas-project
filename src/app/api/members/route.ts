import { z } from 'zod';
import { query } from '@/lib/db';
import { HttpError, requireRole } from '@/lib/guard';

const Body = z.object({ email: z.string().email().toLowerCase() });

/** Adds an existing user (already signed up) as MEMBER. Promotion to ADMIN is OWNER-only (see members/[userId]). */
export const POST = requireRole(['OWNER', 'ADMIN'], async (req, { org }) => {
  const { email } = Body.parse(await req.json());
  const user = (await query('SELECT id FROM users WHERE email = $1', [email])).rows[0];
  if (!user) throw new HttpError(404, 'No account with that email. Ask them to sign up first.');
  await query("INSERT INTO memberships (org_id, user_id, role) VALUES ($1, $2, 'MEMBER') ON CONFLICT DO NOTHING", [org.id, user.id]);
  return Response.json({ ok: true }, { status: 201 });
});
