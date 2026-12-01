import { ZodError } from 'zod';
import { readSession } from './auth';
import { query, type Ctx, type Role } from './db';
import { getOrg, orgSlugFromHost, type Org } from './tenant';
import { enforceRateLimit } from './rate-limit';

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export type Auth = { org: Org; ctx: Ctx };
type RouteContext<P> = { params: Promise<P> };

function safe<P>(fn: (req: Request, c: RouteContext<P>) => Promise<Response>) {
  return async (req: Request, c: RouteContext<P>): Promise<Response> => {
    try {
      return await fn(req, c);
    } catch (e) {
      if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
      if (e instanceof ZodError) return Response.json({ error: 'Invalid request', fields: e.flatten().fieldErrors }, { status: 400 });
      if (e instanceof SyntaxError) return Response.json({ error: 'Invalid JSON' }, { status: 400 });
      console.error(e);
      return Response.json({ error: 'Internal error' }, { status: 500 });
    }
  };
}

/** CSRF defence-in-depth on top of SameSite=Lax: reject cross-origin state-changing requests. */
function assertSameOrigin(req: Request) {
  if (req.method === 'GET' || req.method === 'HEAD') return;
  const origin = req.headers.get('origin');
  if (!origin) return;
  let host: string | null = null;
  try {
    host = new URL(origin).host;
  } catch {}
  if (host !== req.headers.get('host')) throw new HttpError(403, 'Cross-origin request blocked');
}

export async function orgFromRequest(req: Request): Promise<Org> {
  const slug = orgSlugFromHost(req.headers.get('host'));
  const org = slug ? await getOrg(slug) : undefined;
  if (!org) throw new HttpError(404, 'Organization not found');
  return org;
}

/** For unauthenticated endpoints (login, signup, public booking). */
export const publicRoute = <P = Record<string, string>>(handler: (req: Request, params: P) => Promise<Response>) =>
  safe<P>(async (req, { params }) => {
    assertSameOrigin(req);
    const path = new URL(req.url).pathname;
    if (path.endsWith('/auth/login')) await enforceRateLimit(req, 'login', 8, 60);
    else if (path.endsWith('/auth/signup')) await enforceRateLimit(req, 'signup', 3, 3600);
    else if (path.endsWith('/public/bookings')) await enforceRateLimit(req, 'public-booking', 5, 60);
    else await enforceRateLimit(req, 'public-api', 60, 60);
    return handler(req, await params);
  });

/** Guard for every authenticated endpoint. Role comes from a verified membership row. */
export const requireRole = <P = Record<string, string>>(
  allowed: Role[],
  handler: (req: Request, auth: Auth, params: P) => Promise<Response>,
) =>
  safe<P>(async (req, { params }) => {
    assertSameOrigin(req);
    const org = await orgFromRequest(req);
    const userId = await readSession();
    if (!userId) throw new HttpError(401, 'Unauthenticated');
    const { rows } = await query('SELECT role FROM memberships WHERE org_id = $1 AND user_id = $2', [org.id, userId]);
    const role = rows[0]?.role as Role | undefined;
    if (!role || !allowed.includes(role)) throw new HttpError(403, 'Forbidden');
    const path = new URL(req.url).pathname;
    const scope = path.startsWith('/api/ai/') ? 'ai-api' : path.startsWith('/api/messages') ? 'messaging-api' : 'authenticated-api';
    const limit = scope === 'ai-api' ? 10 : scope === 'messaging-api' ? 20 : 120;
    await enforceRateLimit(req, scope + ':' + org.id, limit, 60, userId);
    return handler(req, { org, ctx: { orgId: org.id, userId, role } }, await params);
  });
