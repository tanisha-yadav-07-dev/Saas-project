import { z } from 'zod';
import { hashPassword } from '@/lib/auth';
import { transaction } from '@/lib/db';
import { HttpError, publicRoute } from '@/lib/guard';
import { RESERVED_SLUGS, orgUrl } from '@/lib/tenant';

const Body = z.object({
  orgName: z.string().trim().min(2).max(80),
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/),
  email: z.string().email().toLowerCase(),
  password: z.string().min(12).max(128),
});

export const POST = publicRoute(async (req) => {
  const b = Body.parse(await req.json());
  if (RESERVED_SLUGS.has(b.slug)) throw new HttpError(409, 'Subdomain unavailable');
  const passwordHash = await hashPassword(b.password);
  try {
    await transaction(async (c) => {
      const org = (await c.query('INSERT INTO organizations (slug, name) VALUES ($1, $2) RETURNING id', [b.slug, b.orgName])).rows[0];
      const user = (await c.query('INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id', [b.email, passwordHash])).rows[0];
      await c.query("INSERT INTO memberships (org_id, user_id, role) VALUES ($1, $2, 'OWNER')", [org.id, user.id]);
    });
  } catch (e) {
    const err = e as { code?: string; constraint?: string };
    if (err.code === '23505') {
      throw new HttpError(409, err.constraint === 'users_email_key' ? 'Email already registered' : 'Subdomain unavailable');
    }
    throw e;
  }
  return Response.json({ url: orgUrl(b.slug, '/login') }, { status: 201 });
});
