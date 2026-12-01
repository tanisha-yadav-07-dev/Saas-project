import { Pool, type PoolClient } from 'pg';
import { env } from './env';

export type Role = 'OWNER' | 'ADMIN' | 'MEMBER';
/** SYSTEM is restricted to trusted server-side code paths (auth, webhooks, tenant lookup). */
export type Ctx = { orgId: string; userId: string | null; role: Role | 'SYSTEM' };

const g = globalThis as unknown as { pgPool?: Pool };
const pool = () => (g.pgPool ??= new Pool({ connectionString: env('DATABASE_URL'), max: 10, ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: true } : undefined }));

export async function transaction<T>(fn: (c: PoolClient) => Promise<T>, ctx?: Ctx): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query('BEGIN');
    if (ctx) {
      await c.query(
        \`SELECT set_config('app.current_org_id', $1, true),
                set_config('app.current_user_id', $2, true),
                set_config('app.current_role', $3, true)\`,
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

/** Runs a trusted server-only query under the restricted SYSTEM RLS policy.
 * Never pass user-controlled SQL; values must always be parameterized.
 */
export const query = (text: string, params?: unknown[]) =>
  transaction(c => c.query(text, params), { orgId: '00000000-0000-0000-0000-000000000000', userId: null, role: 'SYSTEM' });

/** Runs tenant data queries under transaction-local RLS context (safe with pooled connections). */
export const withTenant = <T>(ctx: Ctx, fn: (c: PoolClient) => Promise<T>) => transaction(fn, ctx);
