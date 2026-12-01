import { env } from './env';

/**
 * Single-account deployment gate.
 * The address is supplied only by the server environment; it is never accepted
 * from a request, cookie, query parameter, or AI prompt.
 */
export function isDeploymentOwner(email: string | null | undefined): boolean {
  if (!email) return false;
  const configured = env('OWNER_EMAIL').trim().toLowerCase();
  return email.trim().toLowerCase() === configured;
}
