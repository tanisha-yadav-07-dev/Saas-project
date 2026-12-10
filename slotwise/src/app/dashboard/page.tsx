import Link from 'next/link'
import { redirect } from 'next/navigation'
import Flash from '@/components/Flash'
import { LocalTime } from '@/components/client'
import { createAdmin, createClient } from '@/lib/server'
import { money, PLANS } from '@/lib/util'
import * as A from '../actions'
import WorkspaceShell from '@/components/WorkspaceShell'
import SubmitButton from '@/components/SubmitButton'

type SB = Awaited<ReturnType<typeof createClient>>
const tone = (s: string) => (['paid', 'fulfilled', 'confirmed', 'active'].includes(s) ? 'ok' : ['canceled', 'refunded', 'past_due'].includes(s) ? 'bad' : 'warn')
const Pill = ({ s }: { s: string }) => <span className={`pill ${tone(s)}`}>{s}</span>

const shopifyMessages: Record<string, string> = {
  connected: 'Shopify authorization completed. Slotwise can now securely access the approved read-only scopes.',
  not_configured: 'Add the Shopify app credentials and token encryption key to the server environment before connecting.',
  invalid_store: 'Enter a valid Shopify myshopify.com store domain.',
  forbidden: 'Only this store’s owner or an admin can connect Shopify.',
  verification_failed: 'Shopify callback verification failed. Please start the connection again.',
  state_failed: 'The Shopify connection session could not be verified. Please try again.',
  state_expired: 'The Shopify authorization expired. Please start again.',
  session_changed: 'Your Slotwise sign-in changed during authorization. Please sign in and try again.',
  token_exchange_failed: 'Shopify did not approve the authorization code. Check the app URL and callback URL settings.',
  token_response_invalid: 'Shopify returned an incomplete token response.',
  save_failed: 'The Shopify connection could not be saved. This shop may already be connected to another Slotwise store.',
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ org?: string; shopify?: string }> }) {
  const sp = await searchParams
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/login?next=/dashboard')

  const { data: mem } = await sb.from('org_members').select('role, organizations(id, slug, name, currency)').eq('user_id', user.id).neq('role', 'customer')
  const m = mem?.find((x: any) => {
    const organization = Array.isArray(x.organizations) ? x.organizations[0] : x.organizations
    return organization?.slug === sp.org
  }) ?? mem?.[0]

  if (!m) {
    return (
      <WorkspaceShell email={user.email ?? 'Account'}>
        <main className="wrap dash">
          <section className="workspace-overview">
            <div className="kicker">Your account</div>
            <h1 className="display">Dashboard.</h1>
            <p className="sub">Manage your profile, stores, messages and schedule from one place.</p>
            <div className="workspace-shortcuts">
              <Link href="/profile" className="workspace-shortcut"><span>◉</span><b>Profile & settings</b><small>Update your account details</small></Link>
              <Link href="/my-stores" className="workspace-shortcut"><span>▦</span><b>My stores</b><small>View and manage your stores</small></Link>
              <Link href="/messages" className="workspace-shortcut"><span>✉</span><b>Messages</b><small>Review messages you have sent</small></Link>
              <Link href="/scheduled" className="workspace-shortcut"><span>◷</span><b>Schedule</b><small>View your session requests</small></Link>
            </div>
          </section>
          <div className="panel">
            <div className="kicker">Get started</div>
            <h2>Open your store.</h2>
            <p className="mute">Create a store whenever you are ready. Your account dashboard and settings are available now.</p>
            <Flash />
            <form action={A.createStore} className="card stack store-create-form">
              <label htmlFor="new-store-name">Store name <span aria-hidden="true">*</span></label>
              <input id="new-store-name" name="name" placeholder="e.g. Dr. Meera Wellness" required minLength={2} maxLength={80} autoComplete="organization" />
              <label htmlFor="new-store-description">Description <span aria-hidden="true">*</span></label>
              <textarea id="new-store-description" name="description" placeholder="Describe your practice, services and what customers can expect." required minLength={10} maxLength={500} rows={4} />
              <label htmlFor="new-store-keywords">Tags or keywords <span aria-hidden="true">*</span></label>
              <input id="new-store-keywords" name="keywords" placeholder="wellness, consultation, online" required maxLength={240} />
              <small className="mute">Separate up to 8 keywords with commas.</small>
              <label htmlFor="new-store-category">Store category <span aria-hidden="true">*</span></label>
              <select id="new-store-category" name="category" defaultValue="" required>
                <option value="" disabled>Select your category</option>
                <option value="doctor">Doctor</option><option value="coach">Coach</option><option value="consultant">Consultant</option>
              </select>
              <label htmlFor="new-store-currency">Store currency</label>
              <select id="new-store-currency" name="currency" defaultValue="USD"><option>USD</option><option>EUR</option><option>GBP</option><option>INR</option></select>
              <section className="store-create-integration" aria-labelledby="new-store-shopify-heading">
                <div className="store-create-integration-copy">
                  <span className="kicker">Optional integration</span>
                  <h3 id="new-store-shopify-heading">Connect with Shopify</h3>
                  <p className="mute small">Already have a Shopify store? Add its domain and continue to Shopify to approve the connection after your Slotwise store is created.</p>
                </div>
                <label htmlFor="new-store-shopify-domain">Shopify store domain</label>
                <input id="new-store-shopify-domain" name="shopify_shop" type="text" placeholder="your-store.myshopify.com" autoComplete="url" pattern="[A-Za-z0-9][A-Za-z0-9-]*\.myshopify\.com" maxLength={120} />
                <small className="mute">Leave this blank to connect Shopify later from your store dashboard.</small>
              </section>
              <p className="mute small">Your Slotwise store URL is generated automatically.</p>
              <SubmitButton className="btn red" pendingLabel="Creating store…">Create store</SubmitButton>
            </form>
          </div>
        </main>
      </WorkspaceShell>
    )
  }

  const org = (Array.isArray(m.organizations) ? m.organizations[0] : m.organizations) as { id: string; slug: string; name: string; currency: string } | undefined
  if (!org) redirect('/dashboard')
  const role: string = m.role
  const isAdmin = role === 'owner' || role === 'admin'
  const { data: sub } = await sb.from('subscriptions').select('plan,status').eq('org_id', org.id).single()
  const readOnly = sub?.status !== 'active'
  const d = isAdmin ? await loadAdmin(sb, org.id) : null
  const staff = role === 'staff' ? await loadStaff(sb, org.id) : null
  const { data: shopifyConnection } = isAdmin
    ? await createAdmin().from('shopify_connections').select('shop_domain,granted_scopes').eq('org_id', org.id).maybeSingle()
    : { data: null }
  const hid = (<><input type="hidden" name="org_id" value={org.id} /><input type="hidden" name="slug" value={org.slug} /></>)
  const cur = org.currency as string

  return (
    <WorkspaceShell email={user.email ?? 'Account'}>
    <main className="wrap dash">
      <div className="row">
        <div><div className="kicker">{role} · {PLANS[(sub?.plan ?? 'starter') as keyof typeof PLANS].label}</div><h2 style={{ margin: '8px 0 0' }}>{org.name}</h2></div>
        <span className="spacer" />
        {mem!.length > 1 && <form className="row"><select name="org" defaultValue={org.slug}>{mem!.map((x: any) => {
          const organization = Array.isArray(x.organizations) ? x.organizations[0] : x.organizations
          return organization ? <option key={organization.slug} value={organization.slug}>{organization.name}</option> : null
        })}</select><button className="btn sm">Switch</button></form>}
        <a className="btn sm" href={`/store/${org.slug}`}>View storefront</a>
      </div>
      <Flash />
      {readOnly && <div className="banner"><b>Read-only mode.</b> Billing is {sub?.status ?? 'missing'}. You can review existing orders and bookings, but publishing and new bookings are paused until billing is updated.</div>}

      {d && (
        <>
          {sp.shopify && <div className="banner">{shopifyMessages[sp.shopify] ?? 'Shopify connection could not be completed.'}</div>}
          <div className="panel">
            <h3>Shopify authorization</h3>
            {shopifyConnection
              ? <p className="small">Connected: <b>{shopifyConnection.shop_domain}</b></p>
              : <p className="mute small">Connect an existing Shopify shop to authorize Slotwise to read its products, orders and inventory.</p>}
            {shopifyConnection?.granted_scopes && <p className="mute small">Approved scopes: {shopifyConnection.granted_scopes}</p>}
            <form method="get" action="/api/integrations/shopify/connect" className="row" style={{ marginTop: 12 }}>
              <input type="hidden" name="org" value={org.id} />
              <input name="shop" type="text" placeholder="your-store.myshopify.com" required pattern="[A-Za-z0-9][A-Za-z0-9-]*\.myshopify\.com" aria-label="Shopify store domain" />
              <button className="btn sm blue">Connect Shopify</button>
            </form>
            <p className="mute small">Read-only access is requested. Your Shopify credentials are encrypted and never sent to the browser. Product and order importing is a separate next step.</p>
          </div>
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
              <div className="panel" id="billing"><h3>Billing</h3>
                <p className="mute small">Plan changes are applied only by the verified Stripe webhook, never by this page.</p>
                <div className="row">
                  {(['pro', 'enterprise'] as const).map((p) => {
                    const configured = Boolean(
                      process.env.STRIPE_SECRET_KEY?.startsWith('sk_test_') &&
                      process.env.STRIPE_WEBHOOK_SECRET &&
                      process.env.SITE_URL &&
                      (p === 'pro' ? process.env.STRIPE_PRICE_ID_PRO : process.env.STRIPE_PRICE_ID_BUSINESS)
                    )
                    return <form key={p} action={A.upgrade}>{hid}<input type="hidden" name="plan" value={p} /><SubmitButton className="btn sm red" pendingLabel="Opening Stripe…" disabled={!configured}>Pay for {PLANS[p].label}</SubmitButton></form>
                  })}
                </div>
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
    </WorkspaceShell>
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
