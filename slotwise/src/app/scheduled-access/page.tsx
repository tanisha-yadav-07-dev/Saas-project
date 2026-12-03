import Link from 'next/link'

export const metadata = { title: 'Scheduled access · slotwise.' }

export default function ScheduledAccess() {
  const next = encodeURIComponent('/scheduled')

  return (
    <main className="wrap" style={{ minHeight: '62vh', display: 'grid', placeItems: 'center', paddingTop: 56, paddingBottom: 72 }}>
      <section className="card" style={{ width: '100%', maxWidth: 560, textAlign: 'center', padding: 'clamp(28px, 6vw, 52px)' }}>
        <div className="eyebrow">Your space on slotwise.</div>
        <h1 className="display" style={{ fontSize: 'clamp(32px, 5vw, 48px)', margin: '14px 0' }}>Your scheduled page is waiting.</h1>
        <p className="mute" style={{ fontSize: 16, margin: '0 auto 26px', maxWidth: 420 }}>
          This page is available when you sign up or sign in. Create an account or log in to see your scheduled sessions, saved profiles and messages.
        </p>
        <div className="row" style={{ justifyContent: 'center', gap: 12 }}>
          <Link href={`/login?next=${next}`} className="btn blue">Sign in</Link>
          <Link href={`/login?mode=signup&next=${next}`} className="btn blue">Sign up</Link>
        </div>
      </section>
    </main>
  )
}
