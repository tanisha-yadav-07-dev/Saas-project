import { notFound } from 'next/navigation';
import { LoginForm } from '@/components/forms';
import { currentOrg } from '@/lib/tenant';

export default async function LoginPage() {
  const org = await currentOrg();
  if (!org) notFound();
  return (
    <main>
      <h1>Sign in to {org.name}</h1>
      <LoginForm />
    </main>
  );
}
