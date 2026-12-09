import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/server'
import WorkspaceShell from '@/components/WorkspaceShell'

export const metadata = { title: 'My stores · slotwise.' }

export default async function MyStoresPage() {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/login?next=%2Fmy-stores')

  const { data: memberships, error } = await sb
    .from('org_members')
    .select('role, organizations(id, slug, name, currency, description, keywords, category)')
    .eq('user_id', user.id)
    .neq('role', 'customer')

  const stores = (memberships ?? []).map((membership: any) => ({
    role: membership.role,
    org: Array.isArray(membership.organizations) ? membership.organizations[0] : membership.organizations,
  })).filter((item: any) => item.org)

  return (
    <WorkspaceShell email={user.email ?? 'Account'}>
      <main className="wrap dash">
        <div className="kicker">Workspace</div>
        <div className="row" style={{ alignItems: 'end', justifyContent: 'space-between' }}>
          <div><h1 className="display">My stores.</h1><p className="sub">Manage the stores you own or work with.</p></div>
          <Link href="/dashboard" className="btn blue">Create a store</Link>
        </div>
        {error ? <p className="flash err">Your store memberships could not be loaded. Refresh and try again.</p> : stores.length ? (
          <div className="grid3">
            {stores.map((item: any) => (
              <article className="card" key={item.org.id}>
                <span className="tag">{item.role} · {item.org.currency}</span>
                <h3><Link href={'/my-stores/' + encodeURIComponent(item.org.slug)}>{item.org.name}</Link></h3>
                <p className="mute small">{item.org.description || 'Add a description to your store.'}</p>
                <p className="mute small">{item.org.category ? item.org.category[0].toUpperCase() + item.org.category.slice(1) : 'Category not set'}</p>
                <div className="row" style={{ marginTop: 18 }}>
                  <Link href={'/my-stores/' + encodeURIComponent(item.org.slug)} className="btn sm blue">Open store</Link>
                  <Link href={'/store/' + encodeURIComponent(item.org.slug)} className="btn sm ghost">View storefront</Link>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="panel">
            <h3>No stores yet</h3>
            <p className="mute">Create your first store to manage products, services, bookings and orders from one place.</p>
            <Link href="/dashboard" className="btn blue">Create your store</Link>
          </div>
        )}
      </main>
    </WorkspaceShell>
  )
}
