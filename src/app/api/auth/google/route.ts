import { createHmac, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { env } from '@/lib/env';
import { HttpError, publicRoute } from '@/lib/guard';
import { orgSlugFromHost } from '@/lib/tenant';

const cookieName = 'google_oauth_state';
const rootDomain = () => env('ROOT_DOMAIN').split(':')[0];
export const googleCookieDomain = () => `.${rootDomain()}`;

export const GET = publicRoute(async req => {
  const slug = orgSlugFromHost(req.headers.get('host'));
  if (!slug) throw new HttpError(400, 'Open Google sign-in from your organization subdomain');
  const nonce = randomBytes(24).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ nonce, slug, issuedAt: Date.now() })).toString('base64url');
  const signature = createHmac('sha256', env('SESSION_SECRET')).update(payload).digest('base64url');
  (await cookies()).set(cookieName, payload + '.' + signature, {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax',
    path: '/api/auth/google/callback', domain: googleCookieDomain(), maxAge: 600,
  });
  const params = new URLSearchParams({
    client_id: env('GOOGLE_CLIENT_ID'),
    redirect_uri: env('GOOGLE_REDIRECT_URI'),
    response_type: 'code',
    scope: 'openid email profile',
    state: nonce,
    prompt: 'select_account',
  });
  return NextResponse.redirect('https://accounts.google.com/o/oauth2/v2/auth?' + params.toString());
});
