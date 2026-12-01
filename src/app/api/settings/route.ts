import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { query, withTenant } from '@/lib/db';
import { requireRole } from '@/lib/guard';
import { assertPublicHttpsUrl } from '@/lib/webhooks';

const validTz = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

const Body = z.object({
  webhookUrl: z.string().url().nullable().optional(),
  availability: z
    .object({
      tz: z.string().refine(validTz),
      weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
      startHour: z.number().int().min(0).max(23),
      endHour: z.number().int().min(1).max(24),
    })
    .refine((a) => a.startHour < a.endHour)
    .optional(),
  pixels: z.array(z.object({ category: z.enum(['analytics', 'marketing']), src: z.string().url().startsWith('https://') })).max(5).optional(),
});

export const GET = requireRole(['OWNER', 'ADMIN'], async (_req, { org, ctx }) => {
  const endpoint = await withTenant(ctx, async (c) =>
    (await c.query('SELECT url FROM webhook_endpoints WHERE organization_id = $1', [org.id])).rows[0],
  );
  return Response.json({ webhookUrl: endpoint?.url ?? null, availability: org.availability, pixels: org.cookie_banner.pixels });
});

/** OWNER/ADMIN. The webhook signing secret is returned once, when the endpoint is first created. */
export const PUT = requireRole(['OWNER', 'ADMIN'], async (req, { org, ctx }) => {
  const b = Body.parse(await req.json());
  if (b.availability) await query('UPDATE organizations SET availability = $1 WHERE id = $2', [b.availability, org.id]);
  if (b.pixels) await query('UPDATE organizations SET cookie_banner = $1 WHERE id = $2', [{ pixels: b.pixels }, org.id]);

  let secret: string | undefined;
  if (b.webhookUrl === null) {
    await withTenant(ctx, (c) => c.query('DELETE FROM webhook_endpoints WHERE organization_id = $1', [org.id]));
  } else if (b.webhookUrl) {
    const url = (await assertPublicHttpsUrl(b.webhookUrl)).toString();
    const generated = `whsec_${randomBytes(24).toString('base64url')}`;
    const inserted = await withTenant(ctx, async (c) =>
      (
        await c.query(
          `INSERT INTO webhook_endpoints (organization_id, url, secret) VALUES ($1, $2, $3)
           ON CONFLICT (organization_id) DO UPDATE SET url = EXCLUDED.url
           RETURNING (xmax = 0) AS inserted`,
          [org.id, url, generated],
        )
      ).rows[0].inserted,
    );
    if (inserted) secret = generated;
  }
  return Response.json({ ok: true, webhookSecret: secret });
});
