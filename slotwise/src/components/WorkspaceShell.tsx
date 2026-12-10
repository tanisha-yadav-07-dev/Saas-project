'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { signOut } from '@/app/actions'

const ITEMS = [
  { label: 'Overview', href: '/dashboard', icon: '⌂' },
  { label: 'Profile & settings', href: '/profile', icon: '◉' },
  { label: 'My stores', href: '/my-stores', icon: '▦' },
  { label: 'Upgrade', href: '/upgrade', icon: '↗' },
  { label: 'Schedule', href: '/scheduled', icon: '◷' },
  { label: 'Messages', href: '/messages', icon: '✉' },
]

export default function WorkspaceShell({ children, email }: { children: React.ReactNode; email: string }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [open])
  const active = (href: string) => href === '/dashboard'
    ? pathname === '/dashboard'
    : pathname === href || pathname.startsWith(href + '/')

  return (
    <div className="workspace-shell">
      <div className="workspace-mobilebar">
        <button className="workspace-menu-button" type="button" aria-expanded={open} aria-controls="workspace-sidebar" onClick={() => setOpen((v) => !v)}>
          <span aria-hidden="true">☰</span> Menu
        </button>
        <span className="workspace-mobile-title">Your account</span>
      </div>
      {open && <button className="workspace-scrim" aria-label="Close navigation" onClick={() => setOpen(false)} />}
      <aside id="workspace-sidebar" className={'workspace-sidebar' + (open ? ' open' : '')} aria-label="Account navigation panel">
        <Link href="/" className="workspace-brand" onClick={() => setOpen(false)}>slotwise<b>.</b></Link>
        <div className="workspace-label">YOUR ACCOUNT</div>
        <nav className="workspace-nav" aria-label="Account navigation">
          {ITEMS.map((item) => (
            <Link key={item.href} href={item.href} onClick={() => setOpen(false)} className={active(item.href) ? 'active' : ''} aria-current={active(item.href) ? 'page' : undefined}>
              <span className="workspace-nav-icon" aria-hidden="true">{item.icon}</span>{item.label}
            </Link>
          ))}
        </nav>
        <div className="workspace-sidebar-bottom">
          <div className="workspace-account">
            <span className="workspace-account-avatar">{(email[0] ?? 'A').toUpperCase()}</span>
            <span className="workspace-account-email" title={email}>{email}</span>
          </div>
          <a className="workspace-utility-link" href="/api/gdpr/export">↓ <span>Export my data</span></a>
          <form action={signOut}><button className="workspace-logout" type="submit">↪ <span>Log out</span></button></form>
        </div>
      </aside>
      <div className="workspace-content">{children}</div>
    </div>
  )
}
