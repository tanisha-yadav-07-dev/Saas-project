import { Pool, type PoolClient } from 'pg';
import { env } from './env';

export type Role = 'OWNER' | 'ADMIN' | 'MEMBER';
/** SYSTEM is only ever set by server code (public booking flow, Stripe webhooks). */
export type Ctx = { orgId: string; userId: string | null; role: Role | 'SYSTEM' };

const g = globalThis as unknown as { pgPool?: Pool };
const pool = () => (g.pgPool ??= new Pool({ connectionString: env('DATABASE_URL'), max: 10 }));

/** For tables without RLS (organizations, users, memberships). Never use for bookings. */
export const query = (text: string, params?: unknown[]) => pool().query(text, params);

export async function transaction<T>(fn: (c: PoolClient) => Promise<T>, ctx?: Ctx): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query('BEGIN');
    if (ctx) {
      await c.query(
        `SELECT set_config('app.current_org_id', $1, true),
                set_config('app.current_user_id', $2, true),
                set_config('app.current_role', $3, true)`,
        [ctx.orgId, ctx.userId ?? '', ctx.role],
      );
    }
    const result = await fn(c);
    await c.query('COMMIT');
    return result;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/** Runs fn in a transaction with the RLS context set (transaction-local, so pool-safe). */
export const withTenant = <T>(ctx: Ctx, fn: (c: PoolClient) => Promise<T>) => transaction(fn, ctx);
