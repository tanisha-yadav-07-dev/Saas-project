'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const TABS = [['Home', '/'], ['Stores', '/stores'], ['Scheduled', '/scheduled'], ['Booking', '/booking']] as const

export default function Nav({ signedIn, name }: { signedIn: boolean; name: string }) {
  const path = usePathname()
  const on = (href: string) => (href === '/' ? path === '/' : path.startsWith(href))
  return (
    <header className="topbar">
      <div className="wrap bar">
        <Link href="/" className="brand">slotwise<b>.</b></Link>
        <span className="spacer" />
        <nav className="tabs">
          {TABS.map(([label, href]) => (
            <Link key={href} href={href} data-tour={`nav-${label.toLowerCase()}`} className={on(href) ? 'on' : ''}>{label}</Link>
          ))}
          <button data-tour="nav-help" onClick={() => window.dispatchEvent(new Event('mimi:open'))}>Help</button>
        </nav>
        {signedIn ? (
          <Link href="/dashboard" className="account-avatar" aria-label="Open your account dashboard" title="Account dashboard">
            {(name[0] ?? '?').toUpperCase()}
          </Link>
        ) : (
          <div className="row" style={{ gap: 8 }}>
            <Link href="/login" className="btn sm blue">Sign in</Link>
            <Link href="/login?mode=signup" className="btn sm blue">Sign up</Link>
          </div>
        )}}
      </div>
    </header>
  )
}
