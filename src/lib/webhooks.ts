import { createHmac, randomUUID } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { withTenant } from './db';
import { HttpError } from './guard';

type EventType = 'booking.created' | 'booking.canceled';

export const bookingPayload = (b: Record<string, any>) => ({
  id: b.id,
  status: b.status,
  startsAt: b.starts_at,
  clientName: b.client_name,
  clientEmail: b.client_email,
  amountCents: b.amount_cents,
  assignedMemberId: b.assigned_member_id,
});

function isPrivateIp(ip: string): boolean {
  if (ip.includes(':')) {
    const l = ip.toLowerCase();
    if (l.startsWith('::ffff:')) return isPrivateIp(l.slice(7));
    return l === '::1' || l === '::' || /^f[cd]/.test(l) || /^fe[89ab]/.test(l);
  }
  const [a, b] = ip.split('.').map(Number);
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

/** SSRF guard: https only, no credentials, must resolve to public addresses. */
export async function assertPublicHttpsUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new HttpError(400, 'Invalid URL');
  }
  if (url.protocol !== 'https:' || url.username || url.password) throw new HttpError(400, 'URL must be https without credentials');
  const addrs = await lookup(url.hostname, { all: true }).catch(() => []);
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new HttpError(400, 'URL must resolve to a public address');
  return url;
}

/** Best-effort delivery with HMAC signature: header `x-webhook-signature: t=<unix>,v1=<hex>` over `${t}.${body}`. */
export async function fireWebhook(orgId: string, type: EventType, data: unknown) {
  try {
    const ep = await withTenant({ orgId, userId: null, role: 'SYSTEM' }, async (c) =>
      (await c.query('SELECT url, secret FROM webhook_endpoints WHERE organization_id = $1', [orgId])).rows[0],
    );
    if (!ep) return;
    const url = await assertPublicHttpsUrl(ep.url);
    const body = JSON.stringify({ id: randomUUID(), type, data });
    for (const delay of [0, 2000]) {
      if (delay) await new Promise((r) => setTimeout(r, delay));
      const t = Math.floor(Date.now() / 1000);
      const sig = createHmac('sha256', ep.secret).update(`${t}.${body}`).digest('hex');
      const res = await fetch(url, {
        method: 'POST',
        redirect: 'manual',
        signal: AbortSignal.timeout(5000),
        headers: { 'content-type': 'application/json', 'x-webhook-signature': `t=${t},v1=${sig}` },
        body,
      }).catch(() => null);
      if (res?.ok) return;
    }
    console.error('webhook delivery failed', { orgId, type });
  } catch (e) {
    console.error('webhook error', { orgId, type, message: (e as Error).message });
  }
}
