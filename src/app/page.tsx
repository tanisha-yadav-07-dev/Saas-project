import { redirect } from 'next/navigation';

// The product's public entry point is the professional directory.
// Keep the tenant-specific booking page at /t and send visitors to discovery.
export default function HomePage() {
  redirect('/t/schedule');
}
