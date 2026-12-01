import { query } from '@/lib/db';
import { requireRole } from '@/lib/guard';
import { stripe } from '@/lib/stripe';
import { orgUrl } from '@/lib/tenant';

/** OWNER only. Bank details are entered at Stripe (Connect Express); we never see or store them. */
export const POST = requireRole(['OWNER'], async (_req, { org }) => {
  let account = org.stripe_account_id;
  if (!account) {
    account = (
      await stripe().accounts.create(
        { type: 'express', capabilities: { transfers: { requested: true } }, metadata: { org_id: org.id } },
        { idempotencyKey: `acct_${org.id}` },
      )
    ).id;
    await query('UPDATE organizations SET stripe_account_id = $1 WHERE id = $2 AND stripe_account_id IS NULL', [account, org.id]);
  }
  if (org.payouts_enabled) {
    return Response.json({ url: (await stripe().accounts.createLoginLink(account)).url });
  }
  const link = await stripe().accountLinks.create({
    account,
    type: 'account_onboarding',
    refresh_url: orgUrl(org.slug, '/dashboard'),
    return_url: orgUrl(org.slug, '/dashboard'),
  });
  return Response.json({ url: link.url });
});
