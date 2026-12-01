import { z } from 'zod';
import { withTenant } from '@/lib/db';
import { requireRole } from '@/lib/guard';

const Body = z.object({ action: z.enum(['export', 'scrub']), email: z.string().email().toLowerCase() });

/**
 * OWNER/ADMIN. export: all booking data held for a client email.
 * scrub: erases personal data and private notes but keeps amount/status/date rows for financial records.
 */
export const POST = requireRole(['OWNER', 'ADMIN'], async (req, { ctx }) => {
  const { action, email } = Body.parse(await req.json());
  if (action === 'export') {
    const rows = await withTenant(ctx, async (c) =>
      (
        await c.query(
          `SELECT id, client_name, client_email, starts_at, status, amount_cents, private_notes, created_at
             FROM bookings WHERE organization_id = $1 AND client_email = $2 ORDER BY starts_at`,
          [ctx.orgId, email],
        )
      ).rows,
    );
    return new Response(JSON.stringify({ exportedAt: new Date().toISOString(), subject: email, bookings: rows }, null, 2), {
      headers: { 'content-type': 'application/json', 'content-disposition': 'attachment; filename="booking-history.json"' },
    });
  }
  const scrubbed = await withTenant(ctx, async (c) =>
    (
      await c.query(
        `UPDATE bookings
            SET client_name = '[erased]', client_email = 'erased-' || id || '@invalid.local', private_notes = NULL, scrubbed_at = now()
          WHERE organization_id = $1 AND client_email = $2`,
        [ctx.orgId, email],
      )
    ).rowCount,
  );
  return Response.json({ scrubbed });
});
