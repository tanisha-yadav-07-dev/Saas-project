import 'server-only';
import { readSession } from '@/lib/auth';
import { query } from '@/lib/db';
import { isDeploymentOwner } from '@/lib/owner';
import { HttpError } from '@/lib/errors';

/** Owner-only profile access for this private deployment. */
export async function requireProfileOwner() {
  const userId = await readSession();
  if (!userId) throw new HttpError(401, 'Please sign in first');
  const row = (await query('SELECT email FROM users WHERE id = $1', [userId])).rows[0] as { email: string } | undefined;
  if (!row || !isDeploymentOwner(row.email)) throw new HttpError(403, 'This private profile demo is restricted to its configured owner');
  return { userId, email: row.email };
}
