import { HttpError, publicRoute } from '@/lib/guard';

/**
 * Password login is deliberately disabled for this single-owner demo.
 * The only permitted account must authenticate through verified Google OAuth.
 */
export const POST = publicRoute(async () => {
  throw new HttpError(403, 'Password sign-in is disabled. Use the configured owner Google account.');
});

export const DELETE = publicRoute(async () => {
  const { destroySession } = await import('@/lib/auth');
  await destroySession();
  return Response.json({ ok: true });
});
