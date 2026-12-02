import { notFound } from 'next/navigation';
import Link from 'next/link';
import CookieBanner from '@/components/CookieBanner';
import { BookingForm } from '@/components/forms';
import { currentOrg } from '@/lib/tenant';

export default async function BookingPage() {
  const org = await currentOrg();
  if (!org) notFound();
  return (
    <main>
      <nav style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}><span>{org.name}</span><span style={{display:"flex",gap:"1rem"}}><Link href="/t/schedule">Browse professionals →</Link><Link href="/t/profile">Create your profile</Link></span></nav>
      <h1>Book a consultation with {org.name}</h1>
      <p>${(org.price_cents / 100).toFixed(2)} per session, paid securely by card.</p>
      <BookingForm />
      <CookieBanner pixels={org.cookie_banner.pixels} />
    </main>
  );
}
