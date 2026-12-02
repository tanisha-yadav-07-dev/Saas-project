import Link from 'next/link';
import type { ReactNode } from 'react';

export default function AppShell({ children, active }: { children: ReactNode; active: 'Home'|'Scheduled'|'Booking'|'Help' }) {
  const links = [{label:'Home',href:'/'},{label:'Scheduled',href:'/scheduled'},{label:'Booking',href:'/booking'},{label:'Help',href:'/help'}];
  return <div className="app-shell">
    <header className="app-nav">
      <Link className="app-brand" href="/">slotwise<span>.</span></Link>
      <nav className="app-links" aria-label="Main navigation">{links.map(link=><Link key={link.href} href={link.href} aria-current={active===link.label?'page':undefined}>{link.label}</Link>)}</nav>
    </header>
    <main className="app-content">{children}</main>
    <footer className="app-footer"><span>© Slotwise · Demo scheduling workspace</span><span>Make time for what matters.</span></footer>
  </div>;
}
