import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import Flash from '@/components/Flash'
import WorkspaceShell from '@/components/WorkspaceShell'
import { createClient } from '@/lib/server'
import * as A from '../../actions'

export const metadata = { title: 'Store details · slotwise.' }

const categories = ['doctor', 'coach', 'consultant'] as const

export default async function StoreDetailsPage({ params, searchParams }: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ edit?: string; saved?: string }>
}) {
  const { slug } = await params
  const sp = await searchParams
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/login?next=' + encodeURIComponent('/my-stores/' + slug))

  const { data: org } = await sb.from('organizations')
    .select('id,slug,name,currency,description,keywords,category')
    .eq('slug', slug).eq('is_archived', false).maybeSingle()
  if (!org) notFound()

  const { data: membership } = await sb.from('org_members')
    .select('role').eq('org_id', org.id).eq('user_id', user.id).maybeSingle()
  if (!membership || membership.role === 'customer') notFound()
  const canManage = membership.role === 'owner' || membership.role === 'admin'

  const keywords = Array.isArray(org.keywords) ? org.keywords.join(', ') : ''
  const edit = sp.edit === '1' && canManage
  return (
    <WorkspaceShell email={user.email ?? 'Account'}>
      <main className="wrap dash">
        <Link href="/my-stores" className="view">← My stores</Link>
        <div className="store-detail-head">
          <div><div className="kicker">Store profile · {org.currency}</div><h1 className="display">{org.name}</h1></div>
          {canManage && <Link href={'/my-stores/' + encodeURIComponent(org.slug) + '?edit=1'} className="btn sm ghost store-edit-link" aria-label="Edit store profile">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>
            Edit
          </Link>}
        </div>
        <Flash />
        {sp.saved === '1' && <p className="flash ok" role="status">Store profile saved.</p>}

        {edit ? (
          <form action={A.updateStoreProfile} className="panel stack store-edit-form">
            <input type="hidden" name="org_id" value={org.id} />
            <label htmlFor="edit-store-name">Store name</label>
            <input id="edit-store-name" name="name" required minLength={2} maxLength={80} defaultValue={org.name} />
            <label htmlFor="edit-store-description">Description</label>
            <textarea id="edit-store-description" name="description" required minLength={10} maxLength={500} rows={5} defaultValue={org.description ?? ''} />
            <label htmlFor="edit-store-keywords">Tags or keywords</label>
            <input id="edit-store-keywords" name="keywords" required maxLength={240} defaultValue={keywords} />
            <small className="mute">Separate up to 8 keywords with commas.</small>
            <label htmlFor="edit-store-category">Category</label>
            <select id="edit-store-category" name="category" required defaultValue={org.category ?? ''}>
              <option value="" disabled>Select category</option>
              {categories.map((category) => <option key={category} value={category}>{category[0].toUpperCase() + category.slice(1)}</option>)}
            </select>
            <div className="row"><button className="btn red" type="submit">Save changes</button><Link href={'/my-stores/' + encodeURIComponent(org.slug)} className="btn ghost">Cancel</Link></div>
          </form>
        ) : (
          <section className="panel store-detail-card">
            <p className="store-detail-description">{org.description || 'No description added yet.'}</p>
            <div><div className="kicker">Category</div><p>{org.category ? org.category[0].toUpperCase() + org.category.slice(1) : 'Not set'}</p></div>
            <div><div className="kicker">Tags & keywords</div><div className="store-keywords">{(org.keywords ?? []).map((tag: string) => <span className="store-keyword" key={tag}>{tag}</span>)}</div></div>
            <div><div className="kicker">Store URL</div><p className="mute small">slotwise./{org.slug}</p></div>
          </section>
        )}

      </main>
    </WorkspaceShell>
  )
}
