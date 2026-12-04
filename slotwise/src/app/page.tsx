import Link from 'next/link'
import { createClient } from '@/lib/server'
import { PLANS } from '@/lib/util'\nimport { MOCK_STORES } from '@/lib/mock-stores'
import * as A from './actions'

const LAYERS = [
  { tag: 'Layer 01 · Database', title: 'Postgres says no first', items: ['Row Level Security on every table', 'Overlapping slots rejected by EXCLUDE USING gist', 'Roles cannot self-promote; audit log is append-only'] },
  { tag: 'Layer 02 · Server', title: 'Sessions and money, verified', items: ['HttpOnly session cookies via middleware', 'Stripe events checked by signature, applied once', 'Past-due stores drop into read-only mode'] },
  { tag: 'Layer 03 · Compliance', title: 'Privacy is the default', items: ['Analytics blocked until you click Accept', 'One-click JSON export of your data', 'Soft-deletes: nothing is ever hard-removed'] },
]

export default async function Home() {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  const { data: stores } = await sb.from('organizations').select('slug,name,currency').eq('is_archived', false).order('created_at', { ascending: false }).limit(12)
  const { data: memberships } = user
    ? await sb.from('org_members').select('role, organizations(id)').eq('user_id', user.id).eq('role', 'owner')
    : { data: [] }
  const ownerOrgId = (memberships?.[0]?.organizations as { id?: string } | null)?.id
  const dashboardHref = user ? '/dashboard' : '/login?next=%2Fdashboard'

  return (
    <main className="wrap">
      <header className="hero">
        <div>
          <div className="kicker">Secure commerce platform</div>
          <h1>Sell products. Book time. Trust every request.</h1>
          <p className="lead">One storefront for goods and appointments, where the database itself refuses what it should not allow, even if the browser lies.</p>
          <div className="row" style={{ marginTop: 28 }}>
            <Link href="/booking" className="btn blue">Find a professional</Link>
            <Link href="/dashboard" className="btn ghost">Open your store</Link>
          </div>
        </div>
        <div className="stage" aria-hidden="true">
          <svg className="cube" viewBox="0 0 200 200"><path d="M30 70h100v100H30zM70 30h100v100H70zM30 70l40-40M130 70l40-40M130 170l40-40M30 170l40-40" /></svg>
          <div className="phone">
            <div className="who"><div className="avatar">JD</div><div><b>Jordan Diaz</b><div className="small mute">Studio session, 10:30</div></div></div>
            <ul className="feed">
              <li><i /><div><b>Request received</b>Customer picked a slot</div></li>
              <li><i /><div><b>Postgres</b>Slot locked, double-booking impossible</div></li>
              <li><i /><div><b>Admin</b>Booking approved</div></li>
              <li><i /><div><b>Stripe</b>Signature verified, order paid</div></li>
            </ul>
          </div>
        </div>
      </header>

      <div className="stats">
        <div className="stat"><strong>0</strong><span>double bookings possible, enforced by a database constraint</span></div>
        <div className="stat"><strong>4</strong><span>roles (owner, admin, staff, customer) enforced in RLS</span></div>
        <div className="stat"><strong>HMAC</strong><span>every Stripe webhook verified before it can change anything</span></div>
      </div>

      <section className="block" id="layers">
        <div className="kicker">Three strict layers</div>
        <h2>Never trust the browser.</h2>
        <div className="grid3">
          {LAYERS.map((l) => (
            <article className="card" key={l.tag}>
              <span className="tag">{l.tag}</span><h3>{l.title}</h3>
              <ul>{l.items.map((i) => <li key={i}>{i}</li>)}</ul>
            </article>
          ))}
        </div>
      </section>

      <section className="block" id="stores">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'end' }}>
          <div><div className="kicker">Explore stores</div><h2>Seven storefront ideas. One place to start.</h2><p className="mute">A few examples of what you can build with slotwise.</p></div>
          <Link href="/stores" className="btn ghost">View all stores</Link>
        </div>
        <div className="grid3">
          {MOCK_STORES.map((store) => (
            <article className="card store-card" key={store.slug}>
              <div className="store-avatar" style={{ background: store.tint }} aria-hidden="true">{store.icon}</div>
              <span className="tag">Sample · {store.category}</span>
              <h3>{store.name}</h3>
              <div className="mute small">{store.city}</div>
              <p className="mute small" style={{ margin: '10px 0 0' }}>{store.description}</p>
            </article>
          ))}
        </div>
        <div style={{ marginTop: 20 }}><Link href="/dashboard" className="btn blue">Build your store</Link></div>
      </section>

      <section className="block" id="plans">
        <div className="kicker">Plans</div>
        <h2>Limits enforced where they cannot be bypassed.</h2>
        <div className="grid3">
          {Object.entries(PLANS).map(([k, p]) => (
            <article className="card" key={k}>
              <h3>{p.label}</h3>
              <ul>{p.limits.map((l) => <li key={l}>{l}</li>)}</ul>
              <div style={{ marginTop: 20 }}>
                {k === 'starter' ? (
                  <Link href={dashboardHref} className="btn blue">Free</Link>
                ) : ownerOrgId ? (
                  <form action={A.upgrade}>
                    <input type="hidden" name="org_id" value={ownerOrgId} />
                    <input type="hidden" name="plan" value={k} />
                    <button className="btn blue" type="submit">Pay</button>
                  </form>
                ) : (
                  <Link href={dashboardHref} className="btn blue">Pay</Link>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  )
}
