'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const TABS = [['Home', '/'], ['Stores', '/stores'], ['Scheduled', '/scheduled'], ['Booking', '/booking']] as const

export default function Nav({ signedIn, name }: { signedIn: boolean; name: string }) {
  const path = usePathname()
  const on = (href: string) => (href === '/' ? path === '/' : path.startsWith(href))
  const initials = name.trim()
  const firstLetter = (initials[0] ?? '?').toLocaleUpperCase()
  const avatarPalette = [
    ['#FCE7F3', '#9D174D'], ['#EDE9FE', '#5B21B6'], ['#DBEAFE', '#1D4ED8'],
    ['#D1FAE5', '#065F46'], ['#FEF3C7', '#92400E'], ['#FFEDD5', '#9A3412'],
    ['#CFFAFE', '#155E75'], ['#F3E8FF', '#7E22CE'],
  ] as const
  const [avatarBackground, avatarForeground] = avatarPalette[(initials.charCodeAt(0) || 0) % avatarPalette.length]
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
          <Link href="/dashboard" className="account-avatar" style={{ backgroundColor: avatarBackground, color: avatarForeground }} aria-label="Open your account dashboard" title="Account dashboard">
            <span aria-hidden="true">{firstLetter}</span>
          </Link>
        ) : (
          <div className="row" style={{ gap: 8 }}>
            <Link href="/login" className="btn sm blue">Sign in</Link>
            <Link href="/login?mode=signup" className="btn sm blue">Sign up</Link>
          </div>
        )}
      </div>
    </header>
  )
}
