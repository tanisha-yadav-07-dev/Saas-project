import { z } from 'zod';
import { createSession, destroySession, verifyPassword } from '@/lib/auth';
import { query } from '@/lib/db';
import { HttpError, orgFromRequest, publicRoute } from '@/lib/guard';

const Body = z.object({ email: z.string().email().toLowerCase(), password: z.string().min(1).max(128) });

export const POST = publicRoute(async (req) => {
  const org = await orgFromRequest(req);
  const { email, password } = Body.parse(await req.json());
  const user = (await query('SELECT id, password_hash FROM users WHERE email = $1', [email])).rows[0];
  const valid = await verifyPassword(password, user?.password_hash);
  const member = valid
    ? (await query('SELECT 1 FROM memberships WHERE org_id = $1 AND user_id = $2', [org.id, user.id])).rows[0]
    : null;
  if (!member) throw new HttpError(401, 'Invalid credentials');
  await createSession(user.id);
  return Response.json({ ok: true });
});

export const DELETE = publicRoute(async () => {
  await destroySession();
  return Response.json({ ok: true });
});
