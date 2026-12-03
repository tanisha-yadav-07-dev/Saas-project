import Link from 'next/link'
import { notFound } from 'next/navigation'
import Flash from '@/components/Flash'
import ProfileActions from '@/components/ProfileActions'
import { catLabel, getProfile, inr } from '@/lib/profiles'
import { createClient } from '@/lib/server'

export default async function ProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const p = getProfile((await params).id)
  if (!p) notFound()
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  const { data: saved } = user ? await sb.from('saved_profiles').select('profile_id').eq('user_id', user.id).eq('profile_id', p.id) : { data: [] }

  return (
    <main className="wrap" style={{ padding: '40px 24px 64px' }}>
      <Link href="/booking" className="view">← All professionals</Link>
      <div className="card" style={{ marginTop: 18, display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'center' }}>
        <div className="pavatar" style={{ background: p.bg, width: 96, height: 96, fontSize: 52, margin: 0 }} aria-hidden="true">{p.emoji}</div>
        <div style={{ flex: 1, minWidth: 240 }}>
          <div className="pmeta" style={{ justifyContent: 'flex-start', gap: 14 }}><span className="ptag">{catLabel(p.cat)}</span><span className="rate">★ {p.rating}</span></div>
          <h1 style={{ fontSize: 'clamp(30px,4vw,44px)', margin: '6px 0' }}>{p.name}</h1>
          <div className="pspec">{p.specialty} · <span style={{ color: 'var(--city)' }}>{p.city}</span></div>
          <p className="pdesc" style={{ margin: '10px 0 0', fontSize: 15 }}>{p.bio}</p>
        </div>
        <div><b style={{ fontSize: 26 }}>{inr(p.price)}</b> <span className="mute small">/ session</span></div>
      </div>
      <p className="pnote">Sample profile — fictional and not connected to a booking account.</p>
      <Flash />
      <div style={{ marginTop: 20 }}><ProfileActions id={p.id} signedIn={!!user} saved={!!saved?.length} /></div>
    </main>
  )
}
