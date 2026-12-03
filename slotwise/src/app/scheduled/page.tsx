import Link from 'next/link'
import { redirect } from 'next/navigation'
import Flash from '@/components/Flash'
import { LocalTime } from '@/components/client'
import { getProfile, inr } from '@/lib/profiles'
import { createClient } from '@/lib/server'
import { cancelSession } from '../member-actions'

export const metadata = { title: 'Scheduled · slotwise.' }

export default async function Scheduled() {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/scheduled-access?next=%2Fscheduled')

  const [{ data: sessions }, { data: saved }, { data: messages }] = await Promise.all([
    sb.from('schedule_requests').select('id,profile_id,starts_at,note,status').eq('user_id', user.id).order('starts_at'),
    sb.from('saved_profiles').select('profile_id').eq('user_id', user.id).order('created_at', { ascending: false }),
    sb.from('profile_messages').select('id,profile_id,body,created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(10),
  ])

  return (
    <main className="wrap dash" style={{ paddingTop: 48 }}>
      <div><div className="eyebrow">Your space</div><h1 className="display" style={{ fontSize: 'clamp(36px,5vw,56px)', margin: '14px 0 0' }}>Scheduled.</h1></div>
      <Flash />

      <div className="panel"><h3>Session requests</h3>
        {sessions?.length ? (
          <div className="scroll"><table><thead><tr><th>When</th><th>Professional</th><th>Status</th><th /></tr></thead><tbody>
            {sessions.map((s: any) => (
              <tr key={s.id}><td><LocalTime iso={s.starts_at} /></td>
                <td><Link href={`/booking/${s.profile_id}`} className="view">{getProfile(s.profile_id)?.name}</Link></td>
                <td><span className={`pill ${s.status === 'requested' ? 'warn' : 'bad'}`}>{s.status}</span></td>
                <td>{s.status === 'requested' && <form action={cancelSession}><input type="hidden" name="id" value={s.id} /><button className="btn sm ghost">Cancel</button></form>}</td></tr>
            ))}</tbody></table></div>
        ) : <p className="empty">No sessions yet. <Link href="/booking" className="view">Find a professional ↗</Link></p>}
      </div>

      <div className="panel"><h3>Saved profiles</h3>
        {saved?.length ? (
          <div className="row">{saved.map((s: any) => { const p = getProfile(s.profile_id); return p && (
            <Link key={p.id} href={`/booking/${p.id}`} className="chip">{p.emoji} {p.name} · {inr(p.price)}</Link>) })}</div>
        ) : <p className="empty">Star a profile in the directory to keep it here.</p>}
      </div>

      <div className="panel"><h3>Recent messages</h3>
        {messages?.length ? messages.map((m: any) => (
          <div key={m.id} style={{ borderTop: '1px solid var(--line)', padding: '12px 0' }}>
            <div className="small mute">To {getProfile(m.profile_id)?.name} · <LocalTime iso={m.created_at} /></div>
            <div style={{ whiteSpace: 'pre-wrap' }}>{m.body}</div>
          </div>
        )) : <p className="empty">Messages you send will appear here.</p>}
      </div>
    </main>
  )
}
