import { HttpError, publicRoute } from '@/lib/guard';

/** Public account creation is disabled for the private owner-only demo deployment. */
export const POST = publicRoute(async () => {
  throw new HttpError(403, 'Public registration is disabled for this private demo.');
});
