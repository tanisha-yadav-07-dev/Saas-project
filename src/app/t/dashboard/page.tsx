import { notFound, redirect } from 'next/navigation';
import { OwnerActions } from '@/components/forms';
import { readSession } from '@/lib/auth';
import { query, withTenant, type Role } from '@/lib/db';
import { currentOrg } from '@/lib/tenant';

export default async function Dashboard() {
  const org = await currentOrg();
  if (!org) notFound();
  const userId = await readSession();
  if (!userId) redirect('/login');
  const member = (await query('SELECT role FROM memberships WHERE org_id = $1 AND user_id = $2', [org.id, userId])).rows[0];
  if (!member) redirect('/login');
  const role = member.role as Role;

  const bookings = await withTenant({ orgId: org.id, userId, role }, async (c) =>
    (
      await c.query(
        `SELECT id, client_name, starts_at, status, amount_cents FROM bookings
          WHERE organization_id = $1 ORDER BY starts_at DESC LIMIT 100`,
        [org.id],
      )
    ).rows,
  );

  return (
    <main>
      <h1>{org.name}</h1>
      <p>Signed in as {role} · {org.plan === 'pro' ? 'Pro plan' : 'Free plan'}</p>
      {role === 'OWNER' && <OwnerActions plan={org.plan} payoutsEnabled={org.payouts_enabled} />}
      <h2>{role === 'MEMBER' ? 'Your bookings' : 'All bookings'}</h2>
      <table>
        <thead><tr><th>When</th><th>Client</th><th>Status</th><th>Amount</th></tr></thead>
        <tbody>
          {bookings.map((b) => (
            <tr key={b.id}>
              <td>{new Date(b.starts_at).toISOString().slice(0, 16).replace('T', ' ')} UTC</td>
              <td>{b.client_name}</td>
              <td>{b.status}</td>
              <td>${(b.amount_cents / 100).toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
