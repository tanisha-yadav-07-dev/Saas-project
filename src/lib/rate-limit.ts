import { createHash } from 'node:crypto';
import { query } from './db';
import { HttpError } from './guard';

function clientAddress(req: Request) {
  // On Vercel, x-real-ip is platform-populated. Do not trust arbitrary user-supplied
  // query/body identifiers as rate-limit keys.
  return req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
}

export async function enforceRateLimit(req: Request, scope: string, limit: number, windowSeconds: number, identity?: string) {
  const material = [scope, identity ?? clientAddress(req)].join(':');
  const key = createHash('sha256').update(material).digest('hex');
  const result = await query(
    \`INSERT INTO security_rate_limits (bucket_key, window_start, request_count)
     VALUES ($1, to_timestamp(floor(extract(epoch FROM now()) / $2) * $2), 1)
     ON CONFLICT (bucket_key, window_start)
     DO UPDATE SET request_count = security_rate_limits.request_count + 1
     RETURNING request_count\`,
    [key, windowSeconds],
  );
  if (Number(result.rows[0]?.request_count ?? 0) > limit) {
    throw new HttpError(429, 'Too many requests. Please wait before trying again.');
  }
}

export async function enforceAiLimit(req: Request, orgId: string, userId: string) {
  const perUser = Number(process.env.AI_REQUESTS_PER_MINUTE ?? 5);
  const perOrgDaily = Number(process.env.AI_REQUESTS_PER_DAY_PER_ORG ?? 100);
  if (!Number.isInteger(perUser) || perUser < 1 || perUser > 30 ||
      !Number.isInteger(perOrgDaily) || perOrgDaily < 1 || perOrgDaily > 1000) {
    throw new Error('AI rate limit configuration is invalid');
  }
  await enforceRateLimit(req, 'ai-user:' + orgId, perUser, 60, userId);
  await enforceRateLimit(req, 'ai-org-daily', perOrgDaily, 86400, orgId);
}
