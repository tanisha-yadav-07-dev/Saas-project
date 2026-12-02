import { notFound, redirect } from 'next/navigation';
import { OwnerActions } from '@/components/forms';
import WorkspaceTools from '@/components/WorkspaceTools';
import { readSession } from '@/lib/auth';
import { query, withTenant, type Role } from '@/lib/db';
import { isDeploymentOwner } from '@/lib/owner';
import { currentOrg } from '@/lib/tenant';

export default async function Dashboard() {
  const org = await currentOrg();
  if (!org) notFound();
  const userId = await readSession();
  if (!userId) redirect('/login');
  const member = (await query(
    'SELECT m.role, u.email FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.org_id = $1 AND m.user_id = $2',
    [org.id, userId],
  )).rows[0] as { role: Role; email: string } | undefined;
  // Protect the server-rendered dashboard too; API guards alone are not sufficient.
  if (!member || member.role !== 'OWNER' || !isDeploymentOwner(member.email)) redirect('/login?error=owner_account_only');
  const role = member.role;

  const bookings = await withTenant({ orgId: org.id, userId, role }, async c =>
    (await c.query(
      `SELECT id, client_name, client_email, starts_at, status, amount_cents
         FROM bookings WHERE organization_id = $1 ORDER BY starts_at DESC LIMIT 100`, [org.id],
    )).rows,
  );

  return <main>
    <h1>{org.name}</h1>
    <p>Signed in as deployment owner · {org.plan === 'pro' ? 'Pro plan' : 'Free plan'}</p>
    <OwnerActions plan={org.plan} payoutsEnabled={org.payouts_enabled} />
    <p><a href="/t/profile">Build or update your professional profile →</a></p><h2>All bookings</h2>
    <table>
      <thead><tr><th>When</th><th>Client</th><th>Status</th><th>Amount</th></tr></thead>
      <tbody>{bookings.map(b => <tr key={b.id}>
        <td>{new Date(b.starts_at).toLocaleString()}</td><td>{b.client_name}</td><td>{b.status}</td><td>${(b.amount_cents / 100).toFixed(2)}</td>
      </tr>)}</tbody>
    </table>
    <WorkspaceTools bookings={bookings} />
  </main>;
}
