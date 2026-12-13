import Directory from '@/components/Directory'
import Flash from '@/components/Flash'
import { CATEGORIES, type CatId } from '@/lib/profiles'
import { createClient } from '@/lib/server'

export const metadata = { title: 'Booking · slotwise.' }

export default async function Booking({ searchParams }: { searchParams: Promise<{ cat?: string; q?: string }> }) {
  const sp = await searchParams
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  const { data: saved } = user ? await sb.from('saved_profiles').select('profile_id').eq('user_id', user.id) : { data: [] }
  const cat = CATEGORIES.some((c) => c.id === sp.cat) ? (sp.cat as CatId) : 'all'

  return (
    <main className="wrap" style={{ paddingTop: 56 }}>
      <div className="eyebrow">The directory</div>
      <h1 className="display">Find the right professional.</h1>
      <p className="sub">Search specialists, explore their profiles, and request a time that works for you.</p>
      <Flash />
      <Directory saved={(saved ?? []).map((s: { profile_id: string }) => s.profile_id)} userId={user?.id ?? ''} initialCat={cat} initialQ={(sp.q ?? '').slice(0, 60)} />
    </main>
  )
}
