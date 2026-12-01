import { notFound } from 'next/navigation';
import CookieBanner from '@/components/CookieBanner';
import { BookingForm } from '@/components/forms';
import { currentOrg } from '@/lib/tenant';

export default async function BookingPage() {
  const org = await currentOrg();
  if (!org) notFound();
  return (
    <main>
      <h1>Book a consultation with {org.name}</h1>
      <p>${(org.price_cents / 100).toFixed(2)} per session, paid securely by card.</p>
      <BookingForm />
      <CookieBanner pixels={org.cookie_banner.pixels} />
    </main>
  );
}
