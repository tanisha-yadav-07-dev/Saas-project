import { randomUUID } from 'node:crypto';
import { withTenant } from './db';
import { HttpError } from './guard';
import { stripe } from './stripe';
import type { Org } from './tenant';

export type UsageKind = 'sms_reminder' | 'ai_summary';

/**
 * Call BEFORE sending an SMS reminder or generating an AI summary.
 * Records the event and reports it to the Stripe meter of the same name ($0.25 per unit on the Pro plan).
 */
export async function meterUsage(org: Org, kind: UsageKind): Promise<void> {
  if (org.plan !== 'pro' || !org.stripe_customer_id) throw new HttpError(402, 'Pro plan required');
  const id = randomUUID();
  await withTenant({ orgId: org.id, userId: null, role: 'SYSTEM' }, (c) =>
    c.query('INSERT INTO usage_events (id, organization_id, kind) VALUES ($1, $2, $3)', [id, org.id, kind]),
  );
  await stripe().billing.meterEvents.create({
    event_name: kind,
    identifier: id,
    payload: { stripe_customer_id: org.stripe_customer_id, value: '1' },
  });
}
