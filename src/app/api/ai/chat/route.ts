import { z } from 'zod';
import { withTenant } from '@/lib/db';
import { HttpError, requireRole } from '@/lib/guard';
import { xaiChat } from '@/lib/providers';

export const maxDuration = 60;

const Body = z.object({
  message: z.string().trim().min(1).max(3000),
  bookingId: z.string().uuid().optional(),
});

export const POST = requireRole(['OWNER', 'ADMIN', 'MEMBER'], async (req, { ctx }) => {
  const b = Body.parse(await req.json());
  let bookingContext: Record<string, unknown> | null = null;
  if (b.bookingId) {
    bookingContext = await withTenant(ctx, async c => (await c.query(
      `SELECT client_name, starts_at, duration_minutes, status, amount_cents
         FROM bookings WHERE id = $1 AND organization_id = $2`, [b.bookingId, ctx.orgId],
    )).rows[0] ?? null);
    if (!bookingContext) throw new HttpError(404, 'Booking not found');
  }
  const reply = await xaiChat([
    { role: 'system', content: 'You are the business operations assistant inside a multi-tenant booking SaaS. Be concise, practical, and accurate. Do not claim to send messages, change bookings, or access data unless the user invokes the relevant app action. Never invent business or customer details.' },
    { role: 'user', content: JSON.stringify({ question: b.message, selectedBooking: bookingContext }) },
  ]);
  return Response.json({ reply });
});
