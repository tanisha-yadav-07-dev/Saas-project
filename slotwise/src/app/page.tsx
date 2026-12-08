import { createClient } from '@/lib/server'
import { PLANS } from '@/lib/util'
import * as A from './actions'
import HomeLanding from '@/components/HomeLanding'

export default async function Home() {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  const { data: memberships } = user
    ? await sb.from('org_members').select('role, organizations(id)').eq('user_id', user.id).eq('role', 'owner')
    : { data: [] }
  const ownerOrgId = (memberships?.[0]?.organizations as { id?: string } | null)?.id
  const dashboardHref = user ? '/dashboard' : '/login?next=%2Fdashboard'

  return (
    <main className="wrap">
      <HomeLanding plansSection={(
        <section className="block" id="plans">
          <div className="kicker">Plans</div>
          <h2>Start simple. Grow when you’re ready.</h2>
          <div className="grid3">
            {Object.entries(PLANS).map(([k, p]) => (
              <article className="card" key={k}>
                <h3>{p.label}</h3>
                <ul>{p.limits.map((l) => <li key={l}>{l}</li>)}</ul>
                <div style={{ marginTop: 20 }}>
                  {k === 'starter' ? (
                    <a href={dashboardHref} className="btn blue">Free</a>
                  ) : ownerOrgId ? (
                    <form action={A.upgrade}>
                      <input type="hidden" name="org_id" value={ownerOrgId} />
                      <input type="hidden" name="plan" value={k} />
                      <button className="btn blue" type="submit">Pay</button>
                    </form>
                  ) : (
                    <a href={dashboardHref} className="btn blue" data-requires-store="true">Pay</a>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      )} />

    </main>
  )
}
