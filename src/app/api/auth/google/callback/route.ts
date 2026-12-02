import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createSession } from '@/lib/auth';
import { env } from '@/lib/env';
import { query } from '@/lib/db';
import { getOrg, orgUrl } from '@/lib/tenant';
import { googleCookieDomain } from '@/lib/google-oauth';
import { isDeploymentOwner } from '@/lib/owner';
import { enforceRateLimit } from '@/lib/rate-limit';

type State = { nonce: string; slug: string; issuedAt: number };

function validState(cookie: string | undefined, state: string | null): State | null {
  if (!cookie || !state) return null;
  const [payload, signature] = cookie.split('.');
  if (!payload || !signature) return null;
  const expected = createHmac('sha256', env('SESSION_SECRET')).update(payload).digest();
  const actual = Buffer.from(signature, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as State;
    if (data.nonce !== state || !data.slug || Date.now() - data.issuedAt > 10 * 60 * 1000 || data.issuedAt > Date.now() + 30000) return null;
    return data;
  } catch { return null; }
}

export async function GET(req: Request) {
  await enforceRateLimit(req, 'google-oauth-callback', 10, 60);
  const url = new URL(req.url);
  const jar = await cookies();
  const stateCookie = jar.get('google_oauth_state')?.value;
  jar.set('google_oauth_state', '', {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax',
    path: '/api/auth/google/callback', domain: googleCookieDomain(), maxAge: 0,
  });
  const state = validState(stateCookie, url.searchParams.get('state'));
  if (!state) return new Response('Invalid or expired Google sign-in state', { status: 400 });
  const loginUrl = orgUrl(state.slug, '/login?error=google_sign_in_failed');
  const code = url.searchParams.get('code');
  if (!code || url.searchParams.has('error')) return NextResponse.redirect(loginUrl);

  try {
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: env('GOOGLE_CLIENT_ID'),
        client_secret: env('GOOGLE_CLIENT_SECRET'),
        redirect_uri: env('GOOGLE_REDIRECT_URI'),
        grant_type: 'authorization_code',
      }),
      signal: AbortSignal.timeout(12000),
      cache: 'no-store',
    });
    if (!tokenResponse.ok) return NextResponse.redirect(loginUrl);
    const token = await tokenResponse.json() as { access_token?: string };
    if (!token.access_token) return NextResponse.redirect(loginUrl);

    const profileResponse = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: 'Bearer ' + token.access_token },
      signal: AbortSignal.timeout(12000),
      cache: 'no-store',
    });
    if (!profileResponse.ok) return NextResponse.redirect(loginUrl);
    const profile = await profileResponse.json() as { email?: string; email_verified?: boolean };
    if (!profile.email || profile.email_verified !== true || !isDeploymentOwner(profile.email)) {
      return NextResponse.redirect(orgUrl(state.slug, '/login?error=owner_account_only'));
    }

    const org = await getOrg(state.slug);
    if (!org) return NextResponse.redirect(loginUrl);
    const user = (await query('SELECT id FROM users WHERE email = $1', [profile.email.toLowerCase()])).rows[0];
    if (!user) return NextResponse.redirect(orgUrl(state.slug, '/login?error=owner_account_not_provisioned'));
    const membership = (await query('SELECT 1 FROM memberships WHERE org_id = $1 AND user_id = $2', [org.id, user.id])).rows[0];
    if (!membership) return NextResponse.redirect(orgUrl(state.slug, '/login?error=owner_membership_required'));

    await createSession(user.id, googleCookieDomain());
    const hasProfile = (await query('SELECT 1 FROM professional_profiles WHERE user_id = $1', [user.id])).rows.length > 0;
    return NextResponse.redirect(orgUrl(state.slug, hasProfile ? '/dashboard' : '/profile'));
  } catch (error) {
    console.error('Google OAuth callback failed:', error instanceof Error ? error.name : 'UnknownError');
    return NextResponse.redirect(loginUrl);
  }
}
