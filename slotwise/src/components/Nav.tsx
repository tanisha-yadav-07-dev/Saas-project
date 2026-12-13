'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const TABS = [['Home', '/'], ['Stores', '/stores'], ['Scheduled', '/scheduled'], ['Booking', '/booking']] as const

// Stable per-account colour: it looks random across users but never changes
// between renders, reloads, or devices. The palette uses readable contrast.
const AVATAR_PALETTE = [
  ['#FCE7F3', '#9D174D', '#F9A8D4'],
  ['#DBEAFE', '#1E40AF', '#93C5FD'],
  ['#DCFCE7', '#166534', '#86EFAC'],
  ['#FEF3C7', '#92400E', '#FCD34D'],
  ['#EDE9FE', '#5B21B6', '#C4B5FD'],
  ['#FFEDD5', '#9A3412', '#FDBA74'],
  ['#CFFAFE', '#155E75', '#67E8F9'],
  ['#F3E8FF', '#6B21A8', '#D8B4FE'],
  ['#FEE2E2', '#991B1B', '#FCA5A5'],
  ['#E0E7FF', '#3730A3', '#A5B4FC'],
  ['#FCE7D6', '#854D0E', '#F5C18A'],
  ['#D1FAE5', '#065F46', '#6EE7B7'],
] as const

function avatarColour(userId: string) {
  let hash = 2166136261
  for (let i = 0; i < userId.length; i++) {
    hash ^= userId.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return AVATAR_PALETTE[(hash >>> 0) % AVATAR_PALETTE.length]
}

export default function Nav({ signedIn, name, userId }: { signedIn: boolean; name: string; userId: string }) {
  const path = usePathname()
  const on = (href: string) => (href === '/' ? path === '/' : path.startsWith(href))
  const displayName = name.trim()
  const initial = Array.from(displayName)[0]?.toLocaleUpperCase() ?? '?'
  const [avatarBackground, avatarForeground, avatarBorder] = avatarColour(userId)

  return (
    <header className="topbar">
      <div className="wrap bar">
        <Link href="/" className="brand">slotwise<b>.</b></Link>
        <span className="spacer" />
        <nav className="tabs">
          {TABS.map(([label, href]) => (
            <Link
              key={href}
              href={href}
              // Prefetch only the public store directory; avoid background requests for user-specific routes.
              prefetch={href === '/stores'}
              data-tour={`nav-${label.toLowerCase()}`}
              className={on(href) ? 'on' : ''}
            >
              {label}
            </Link>
          ))}
          <button data-tour="nav-help" onClick={() => window.dispatchEvent(new Event('mimi:open'))}>Help</button>
        </nav>
        {signedIn ? (
          <Link
            href="/dashboard"
            className="account-avatar"
            aria-label={`Open ${displayName || 'your'} account dashboard`}
            title={displayName || 'Account dashboard'}
            style={{
              width: 40,
              height: 40,
              flex: '0 0 40px',
              display: 'grid',
              placeItems: 'center',
              borderRadius: '50%',
              backgroundColor: avatarBackground,
              color: avatarForeground,
              border: `1px solid ${avatarBorder}`,
              fontSize: 16,
              fontWeight: 800,
              lineHeight: 1,
            }}
          >
            {initial}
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
