import Link from 'next/link'
import { redirect } from 'next/navigation'
import Flash from '@/components/Flash'
import SubmitButton from '@/components/SubmitButton'
import WorkspaceShell from '@/components/WorkspaceShell'
import * as A from '../actions'
import { createClient } from '@/lib/server'
import { PLANS } from '@/lib/util'

export const metadata = { title: 'Upgrade · slotwise.' }

export default async function UpgradePage() {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/login?next=%2Fupgrade')

  const { data: memberships, error } = await sb
    .from('org_members')
    .select('role, organizations(id, slug, name)')
    .eq('user_id', user.id)
    .eq('role', 'owner')

  const stores = (memberships ?? [])
    .map((membership: any) => ({
      role: membership.role,
      org: Array.isArray(membership.organizations) ? membership.organizations[0] : membership.organizations,
    }))
    .filter((item: any) => item.org)

  const orgIds = stores.map((item: any) => item.org.id)
  const { data: subscriptions } = orgIds.length
    ? await sb.from('subscriptions').select('org_id, plan, status').in('org_id', orgIds)
    : { data: [] }
  const byOrg = new Map((subscriptions ?? []).map((sub: any) => [sub.org_id, sub]))
  const stripeBaseReady = Boolean(process.env.STRIPE_SECRET_KEY?.startsWith('sk_test_') && process.env.STRIPE_WEBHOOK_SECRET && process.env.SITE_URL)
  const proCheckoutReady = stripeBaseReady && Boolean(process.env.STRIPE_PRICE_ID_PRO)
  const businessCheckoutReady = stripeBaseReady && Boolean(process.env.STRIPE_PRICE_ID_BUSINESS)

  return (
    <WorkspaceShell email={user.email ?? 'Account'}>
      <main className="wrap dash">
        <div className="kicker">Billing</div>
        <h1 className="display">Upgrade your plan.</h1>
        <p className="sub">Choose a plan for a store you own. Payments are handled by Stripe Checkout.</p>
        <Flash />

        {error ? (
          <p className="flash err" role="alert">Your owned stores could not be loaded. Refresh and try again.</p>
        ) : stores.length === 0 ? (
          <section className="panel">
            <h2>Own a store first.</h2>
            <p className="mute">Create a Slotwise store before purchasing a paid plan. The subscription will be attached to that store.</p>
            <Link href="/dashboard" className="btn red">Create a store</Link>
          </section>
        ) : (
          <div className="grid3">
            {stores.map(({ org }: any) => {
              const sub = byOrg.get(org.id) as { plan?: string; status?: string } | undefined
              const currentPlan = sub?.plan && sub.plan in PLANS
                ? PLANS[sub.plan as keyof typeof PLANS].label
                : PLANS.starter.label
              return (
                <article className="card stack" key={org.id}>
                  <span className="tag">Your store</span>
                  <h2>{org.name}</h2>
                  <p className="mute small">Current plan: <b>{currentPlan}</b> · Billing status: {sub?.status ?? 'not available'}</p>
                  <div className="divider" />
                  <div>
                    <h3>{PLANS.pro.label}</h3>
                    <ul>{PLANS.pro.limits.map((limit) => <li key={limit}>{limit}</li>)}</ul>
                    <form action={A.upgrade}>
                      <input type="hidden" name="org_id" value={org.id} />
                      <input type="hidden" name="slug" value={org.slug} />
                      <input type="hidden" name="return_to" value="/upgrade" />
                      <input type="hidden" name="plan" value="pro" />
                      <SubmitButton className="btn red" pendingLabel="Opening Stripe…" disabled={!proCheckoutReady}>Pay for Pro</SubmitButton>
                      {!proCheckoutReady && <p className="mute small">Pro checkout is not configured in this environment yet.</p>}
                    </form>
                  </div>
                  <div>
                    <h3>{PLANS.enterprise.label}</h3>
                    <ul>{PLANS.enterprise.limits.map((limit) => <li key={limit}>{limit}</li>)}</ul>
                    <form action={A.upgrade}>
                      <input type="hidden" name="org_id" value={org.id} />
                      <input type="hidden" name="slug" value={org.slug} />
                      <input type="hidden" name="return_to" value="/upgrade" />
                      <input type="hidden" name="plan" value="enterprise" />
                      <SubmitButton className="btn blue" pendingLabel="Opening Stripe…" disabled={!businessCheckoutReady}>Pay for Business</SubmitButton>
                      {!businessCheckoutReady && <p className="mute small">Business checkout is not configured in this environment yet.</p>}
                    </form>
                  </div>
                </article>
              )
            })}
          </div>
        )}
        <p className="mute small">Checkout currently uses Stripe test mode. Your plan changes only after Slotwise receives and verifies the Stripe subscription webhook.</p>
      </main>
    </WorkspaceShell>
  )
}
