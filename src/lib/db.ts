import 'server-only';
import { createHmac } from 'node:crypto';
import { Pool, type PoolClient } from 'pg';
import { env } from './env';

export type Role = 'OWNER' | 'ADMIN' | 'MEMBER';
/** SYSTEM is restricted to trusted server-side code paths (auth, webhooks, tenant lookup). */
export type Ctx = { orgId: string; userId: string | null; role: Role | 'SYSTEM' };

const g = globalThis as unknown as { pgPool?: Pool };
const pool = () => (g.pgPool ??= new Pool({ connectionString: env('DATABASE_URL'), max: 10, ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: true } : undefined }));

function signContext(ctx: Ctx, txid: string): string {
  const secret = env('RLS_CONTEXT_SECRET');
  if (secret.length < 64) throw new Error('RLS_CONTEXT_SECRET must be at least 64 characters (32 random bytes in hex)');
  return createHmac('sha256', secret)
    .update(`${txid}|${ctx.orgId}|${ctx.userId ?? ''}|${ctx.role}`, 'utf8')
    .digest('hex');
}

export async function transaction<T>(fn: (c: PoolClient) => Promise<T>, ctx?: Ctx): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query('BEGIN');
    if (ctx) {
      // Bind the signature to this PostgreSQL transaction so it cannot be replayed later.
      const txid = String((await c.query('SELECT txid_current()::text AS txid')).rows[0].txid);
      const signature = signContext(ctx, txid);
      await c.query(
        `SELECT set_config('app.current_txid', $1, true),
                set_config('app.current_org_id', $2, true),
                set_config('app.current_user_id', $3, true),
                set_config('app.current_role', $4, true),
                set_config('app.current_signature', $5, true)`,
        [txid, ctx.orgId, ctx.userId ?? '', ctx.role, signature],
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

/** Runs trusted server-only SQL under a signed SYSTEM context. Never pass user-controlled SQL. */
export const query = (text: string, params?: unknown[]) =>
  transaction(c => c.query(text, params), { orgId: '00000000-0000-0000-0000-000000000000', userId: null, role: 'SYSTEM' });

/** Runs tenant data queries under a cryptographically verified, transaction-local RLS context. */
export const withTenant = <T>(ctx: Ctx, fn: (c: PoolClient) => Promise<T>) => transaction(fn, ctx);
