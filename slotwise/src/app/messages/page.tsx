import Link from 'next/link'
import { redirect } from 'next/navigation'
import { LocalTime } from '@/components/client'
import WorkspaceShell from '@/components/WorkspaceShell'
import { getProfile } from '@/lib/profiles'
import { createClient } from '@/lib/server'

export const metadata = { title: 'Messages · slotwise.' }

export default async function MessagesPage() {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/login?next=%2Fmessages')

  const { data: rows, error } = await sb
    .from('profile_messages')
    .select('id,profile_id,body,created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(100)

  const messages = (rows ?? []).filter((row) => row != null)

  return (
    <WorkspaceShell email={user.email ?? 'Account'}>
      <main className="wrap dash">
        <div className="kicker">Workspace</div>
        <h1 className="display">Messages.</h1>
        <p className="sub">Messages you have sent to professionals.</p>
        {error ? <p className="flash err">Messages could not be loaded. Refresh and try again.</p> : messages.length ? (
          <div className="panel">
            <div className="kicker">Recent messages</div>
            {messages.map((message) => (
              <article key={message.id} style={{ padding: '16px 0', borderBottom: '1px solid var(--line)' }}>
                <div className="row" style={{ justifyContent: 'space-between', gap: 12 }}>
                  <b>{getProfile(message.profile_id)?.name ?? 'Profile unavailable'}</b>
                  <span className="small mute"><LocalTime iso={message.created_at} /></span>
                </div>
                <p style={{ whiteSpace: 'pre-wrap', margin: '10px 0 0' }}>{message.body}</p>
                <Link href={'/booking/' + encodeURIComponent(message.profile_id)} className="view">View profile ↗</Link>
              </article>
            ))}
          </div>
        ) : (
          <div className="panel">
            <h3>No messages yet</h3>
            <p className="mute">When you message a professional, your sent messages will appear here.</p>
            <Link href="/booking" className="btn blue">Find a professional</Link>
          </div>
        )}
      </main>
    </WorkspaceShell>
  )
}
