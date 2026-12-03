import { redirect } from 'next/navigation'
import Flash from '@/components/Flash'
import { LocalTime } from '@/components/client'
import { createClient } from '@/lib/server'
import { money, PLANS } from '@/lib/util'
import * as A from '../actions'

type SB = Awaited<ReturnType<typeof createClient>>
const tone = (s: string) => (['paid', 'fulfilled', 'confirmed', 'active'].includes(s) ? 'ok' : ['canceled', 'refunded', 'past_due'].includes(s) ? 'bad' : 'warn')
const Pill = ({ s }: { s: string }) => <span className={`pill ${tone(s)}`}>{s}</span>

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ org?: string }> }) {
  const sp = await searchParams
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/login?next=/dashboard')

  const { data: mem } = await sb.from('org_members').select('role, organizations(id, slug, name, currency)').eq('user_id', user.id).neq('role', 'customer')
  const m = mem?.find((x: any) => x.organizations.slug === sp.org) ?? mem?.[0]

  if (!m) {
    return (
      <main className="wrap narrow dash">
        <div className="kicker">Get started</div><h2>Open your store.</h2><Flash />
        <form action={A.createStore} className="card stack">
          <input name="name" placeholder="Store name" required minLength={2} maxLength={80} />
          <input name="slug" placeholder="url-slug" pattern="[a-z0-9\-]{3,40}" required />
          <select name="currency" defaultValue="USD"><option>USD</option><option>EUR</option><option>GBP</option><option>INR</option></select>
          <button className="btn red">Create store</button>
        </form>
      </main>
    )
  }

  const org = m.organizations, role: string = m.role
  const isAdmin = role === 'owner' || role === 'admin'
  const { data: sub } = await sb.from('subscriptions').select('plan,status').eq('org_id', org.id).single()
  const readOnly = sub?.status !== 'active'
  const d = isAdmin ? await loadAdmin(sb, org.id) : null
  const staff = role === 'staff' ? await loadStaff(sb, org.id) : null
  const hid = (<><input type="hidden" name="org_id" value={org.id} /><input type="hidden" name="slug" value={org.slug} /></>)
  const cur = org.currency as string

  return (
    <main className="wrap dash">
      <div className="row">
        <div><div className="kicker">{role} · {PLANS[(sub?.plan ?? 'starter') as keyof typeof PLANS].label}</div><h2 style={{ margin: '8px 0 0' }}>{org.name}</h2></div>
        <span className="spacer" />
        {mem!.length > 1 && <form className="row"><select name="org" defaultValue={org.slug}>{mem!.map((x: any) => <option key={x.organizations.slug} value={x.organizations.slug}>{x.organizations.name}</option>)}</select><button className="btn sm">Switch</button></form>}
        <a className="btn sm" href={`/store/${org.slug}`}>View storefront</a>
      </div>
      <Flash />
      {readOnly && <div className="banner"><b>Read-only mode.</b> Billing is {sub?.status ?? 'missing'}. You can review existing orders and bookings, but publishing and new bookings are paused until billing is updated.</div>}

      {d && (
        <>
          <div className="stats">
            <div className="stat"><strong>{money(d.stats?.revenue_cents ?? 0, cur)}</strong><span>revenue ({d.stats?.orders_paid ?? 0} paid orders)</span></div>
            <div className="stat"><strong>{d.stats?.bookings_active ?? 0}</strong><span>active bookings</span></div>
            <div className="stat"><strong>{d.products.length}</strong><span>products listed</span></div>
          </div>

          <div className="panel"><h3>Catalog</h3>
            <div className="scroll"><table><thead><tr><th>Name</th><th>Price</th><th>Stock</th><th /></tr></thead><tbody>
              {d.products.map((p: any) => (
                <tr key={p.id}><td>{p.name}</td><td>{money(p.amount_cents, cur)}</td><td>{p.stock_count}</td>
                  <td><form action={A.archive}><input type="hidden" name="slug" value={org.slug} /><input type="hidden" name="table" value="products" /><input type="hidden" name="id" value={p.id} /><button className="btn sm ghost">Archive</button></form></td></tr>
              ))}</tbody></table></div>
            <form action={A.addProduct} className="row" style={{ marginTop: 14 }}>{hid}
              <input name="name" placeholder="Product name" required /><input name="price" placeholder="Price e.g. 19.99" required inputMode="decimal" style={{ width: 150 }} />
              <input name="stock" type="number" min={0} defaultValue={10} style={{ width: 90 }} /><button className="btn sm blue" disabled={readOnly}>Publish product</button></form>
          </div>

          <div className="panel"><h3>Bookable services</h3>
            <div className="scroll"><table><thead><tr><th>Name</th><th>Price</th><th>Length</th><th /></tr></thead><tbody>
              {d.resources.map((r: any) => (
                <tr key={r.id}><td>{r.name}</td><td>{money(r.amount_cents, cur)}</td><td>{r.slot_minutes} min</td>
                  <td><form action={A.archive}><input type="hidden" name="slug" value={org.slug} /><input type="hidden" name="table" value="resources" /><input type="hidden" name="id" value={r.id} /><button className="btn sm ghost">Archive</button></form></td></tr>
              ))}</tbody></table></div>
            <form action={A.addResource} className="row" style={{ marginTop: 14 }}>{hid}
              <input name="name" placeholder="Service name" required /><input name="price" placeholder="Price" required inputMode="decimal" style={{ width: 120 }} />
              <input name="minutes" type="number" min={15} max={480} step={15} defaultValue={60} style={{ width: 90 }} /><button className="btn sm blue" disabled={readOnly}>Publish service</button></form>
          </div>

          <div className="panel"><h3>Bookings</h3>
            <div className="scroll"><table><thead><tr><th>When</th><th>Service</th><th>Customer</th><th>Status</th><th>Assign</th><th /></tr></thead><tbody>
              {d.bookings.map((b: any) => (
                <tr key={b.id}><td><LocalTime iso={b.start_time} /></td><td>{b.resources?.name}</td><td>{b.customer_name}</td><td><Pill s={b.status} /></td>
                  <td><form action={A.assignBooking} className="row"><input type="hidden" name="slug" value={org.slug} /><input type="hidden" name="id" value={b.id} />
                    <select name="staff" defaultValue={b.assigned_to ?? ''}><option value="">Unassigned</option>{d.team.filter((t: any) => t.role !== 'customer').map((t: any) => <option key={t.user_id} value={t.user_id}>{t.email}</option>)}</select><button className="btn sm ghost">Save</button></form></td>
                  <td><form action={A.setBooking} className="row"><input type="hidden" name="slug" value={org.slug} /><input type="hidden" name="id" value={b.id} />
                    {b.status === 'pending' && <button name="status" value="confirmed" className="btn sm blue">Approve</button>}
                    {b.status !== 'canceled' && <button name="status" value="canceled" className="btn sm ghost">Cancel</button>}</form></td></tr>
              ))}</tbody></table></div>
          </div>

          <div className="panel"><h3>Orders</h3>
            <div className="scroll"><table><thead><tr><th>Placed</th><th>Total</th><th>Status</th><th /></tr></thead><tbody>
              {d.orders.map((o: any) => (
                <tr key={o.id}><td><LocalTime iso={o.created_at} /></td><td>{money(o.total_cents, o.currency)}</td><td><Pill s={o.status} /></td>
                  <td><form action={A.setOrder} className="row"><input type="hidden" name="slug" value={org.slug} /><input type="hidden" name="id" value={o.id} />
                    {o.status === 'paid' && <button name="op" value="fulfill" className="btn sm blue">Fulfil</button>}
                    {['paid', 'fulfilled'].includes(o.status) && <button name="op" value="refund" className="btn sm ghost">Refund</button>}</form></td></tr>
              ))}</tbody></table></div>
          </div>

          {role === 'owner' && (
            <>
              <div className="panel"><h3>Team</h3>
                <div className="scroll"><table><thead><tr><th>Email</th><th>Role</th></tr></thead><tbody>{d.team.map((t: any) => <tr key={t.user_id}><td>{t.email}</td><td><Pill s={t.role} /></td></tr>)}</tbody></table></div>
                <form action={A.setMember} className="row" style={{ marginTop: 14 }}>{hid}
                  <input name="email" type="email" placeholder="Existing user's email" required />
                  <select name="role" defaultValue="staff"><option>admin</option><option>staff</option><option>customer</option><option value="remove">remove</option></select><button className="btn sm blue">Apply</button></form>
              </div>
              <div className="panel"><h3>Billing</h3>
                <p className="mute small">Plan changes are applied only by the verified Stripe webhook, never by this page.</p>
                <div className="row">{(['pro', 'enterprise'] as const).map((p) => <form key={p} action={A.upgrade}>{hid}<input type="hidden" name="plan" value={p} /><button className="btn sm red">Upgrade to {PLANS[p].label}</button></form>)}</div>
              </div>
            </>
          )}
        </>
      )}

      {staff && (
        <>
          <div className="panel"><h3>My assigned bookings</h3>
            <div className="scroll"><table><thead><tr><th>When</th><th>Customer</th><th>Status</th></tr></thead><tbody>
              {staff.bookings.map((b: any) => <tr key={b.id}><td><LocalTime iso={b.start_time} /></td><td>{b.customer_name}</td><td><Pill s={b.status} /></td></tr>)}</tbody></table></div></div>
          <div className="panel"><h3>Order fulfilment</h3>
            <div className="scroll"><table><thead><tr><th>Placed</th><th>Items</th><th>Status</th></tr></thead><tbody>
              {staff.orders.map((o: any) => <tr key={o.id}><td><LocalTime iso={o.created_at} /></td><td>{o.item_count}</td><td><Pill s={o.status} /></td></tr>)}</tbody></table></div></div>
        </>
      )}
    </main>
  )
}

async function loadAdmin(sb: SB, org: string) {
  const [stats, products, resources, bookings, orders, team] = await Promise.all([
    sb.rpc('revenue_summary', { p_org: org }).single(),
    sb.from('products').select('*').eq('org_id', org).eq('is_archived', false).order('created_at', { ascending: false }),
    sb.from('resources').select('*').eq('org_id', org).eq('is_archived', false).order('created_at', { ascending: false }),
    sb.from('bookings').select('*, resources(name)').eq('org_id', org).order('start_time', { ascending: false }).limit(50),
    sb.from('orders').select('id,status,total_cents,currency,created_at').eq('org_id', org).order('created_at', { ascending: false }).limit(50),
    sb.from('team').select('*').eq('org_id', org),
  ])
  return {
    stats: stats.data as { revenue_cents: number; orders_paid: number; bookings_active: number } | null,
    products: products.data ?? [], resources: resources.data ?? [], bookings: bookings.data ?? [], orders: orders.data ?? [], team: team.data ?? [],
  }
}

async function loadStaff(sb: SB, org: string) {
  const [bookings, orders] = await Promise.all([
    sb.from('assigned_bookings').select('*').eq('org_id', org).order('start_time'),
    sb.from('order_fulfillment').select('*').eq('org_id', org).order('created_at', { ascending: false }).limit(50),
  ])
  return { bookings: bookings.data ?? [], orders: orders.data ?? [] }
}
