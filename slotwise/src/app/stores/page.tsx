import Link from 'next/link'
import { createClient } from '@/lib/server'
import { MOCK_STORES } from '@/lib/mock-stores'

export const metadata = { title: 'Stores | slotwise.', description: 'Explore storefronts and discover what you can build with slotwise.' }

export default async function StoresPage() {
  const sb = await createClient()
  const { data: stores } = await sb.from('organizations').select('slug,name,currency').eq('is_archived', false).order('created_at', { ascending: false })
  const liveStores = stores ?? []

  return (
    <main className="wrap" style={{ paddingTop: 52, paddingBottom: 64 }}>
      <div className="kicker">Store directory</div>
      <div className="row" style={{ alignItems: 'end', justifyContent: 'space-between', gap: 20 }}>
        <div><h1 style={{ fontSize: 'clamp(38px,6vw,64px)' }}>Stores, all in one place.</h1><p className="lead">Browse real storefronts and explore seven fictional examples of what you can create with slotwise.</p></div>
        <Link href="/dashboard" className="btn blue">Build your store</Link>
      </div>

      {liveStores.length > 0 && (
        <section className="block">
          <div className="kicker">Live on slotwise</div><h2>Open storefronts</h2>
          <div className="grid3">
            {liveStores.map((store) => (
              <Link href={`/store/${store.slug}`} className="card store-card" key={store.slug}>
                <span className="tag">{store.currency} · Live store</span><h3>{store.name}</h3>
                <span className="view">Visit storefront →</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="block">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'end' }}>
          <div><div className="kicker">Sample storefronts</div><h2>Seven ideas to get you inspired.</h2></div>
          <span className="mute small">Fictional examples · Not accepting orders</span>
        </div>
        <div className="grid3">
          {MOCK_STORES.map((store) => (
            <article className="card store-card" key={store.slug}>
              <div className="store-avatar" style={{ background: store.tint }} aria-hidden="true">{store.icon}</div>
              <span className="tag">Sample · {store.category}</span>
              <h3>{store.name}</h3>
              <div className="mute small">{store.city}</div>
              <p className="mute small" style={{ margin: '10px 0 18px' }}>{store.description}</p>
              <Link href="/dashboard" className="btn blue">Build a store like this</Link>
            </article>
          ))}
        </div>
      </section>

      <section className="block store-cta">
        <div><div className="kicker">Your turn</div><h2>Ready to build your store?</h2><p className="mute">Set up your storefront, add products or services, and start taking bookings.</p></div>
        <Link href="/dashboard" className="btn blue">Build your store</Link>
      </section>
    </main>
  )
}
