'use client';

import { useState, type FormEvent } from 'react';

async function api(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? 'Request failed');
  return data;
}

function useAction() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await fn(); } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  return { error, busy, run };
}

export function LoginForm() {
  const { error, busy, run } = useAction();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const f = new FormData(e.currentTarget);
    run(async () => {
      await api('/api/auth/login', 'POST', { email: f.get('email'), password: f.get('password') });
      location.href = '/dashboard';
    });
  };
  return <form onSubmit={submit}>
    <p><input name="email" type="email" placeholder="Email" required autoComplete="username" /></p>
    <p><input name="password" type="password" placeholder="Password" required autoComplete="current-password" /></p>
    <button disabled={busy}>Sign in</button><p><a href="/api/auth/google">Continue with Google</a></p>{error && <p role="alert">{error}</p>}
  </form>;
}

export function BookingForm() {
  const { error, busy, run } = useAction();
  const [day, setDay] = useState(new Date().toISOString().slice(0, 10));
  const [slots, setSlots] = useState<string[]>([]);
  const [timezone, setTimezone] = useState('UTC');
  const [slot, setSlot] = useState('');
  const [loadingSlots, setLoadingSlots] = useState(false);

  async function findSlots() {
    setLoadingSlots(true);
    try {
      const fromDate = new Date(day + 'T00:00:00');
      const toDate = new Date(fromDate.getTime() + 24 * 60 * 60 * 1000);
      const params = new URLSearchParams({ from: fromDate.toISOString(), to: toDate.toISOString() });
      const data = await api('/api/public/availability?' + params.toString(), 'GET');
      setSlots(data.slots);
      setTimezone(data.timezone);
      setSlot(data.slots[0] ?? '');
    } catch (e) {
      setSlots([]);
      setSlot('');
      throw e;
    } finally { setLoadingSlots(false); }
  }

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const f = new FormData(e.currentTarget);
    run(async () => {
      if (!slot) throw new Error('Find and select an available time first.');
      const { url } = await api('/api/public/bookings', 'POST', {
        clientName: f.get('name'),
        clientEmail: f.get('email'),
        clientPhone: f.get('phone') || undefined,
        smsConsent: f.get('smsConsent') === 'on',
        startsAt: slot,
      });
      location.href = url;
    });
  };

  return <form onSubmit={submit}>
    <p><input name="name" placeholder="Your name" required maxLength={100} /></p>
    <p><input name="email" type="email" placeholder="Email" required /></p>
    <p><input name="phone" type="tel" placeholder="Phone (international format, e.g. +919876543210)" pattern="\+[1-9][0-9]{7,14}" /></p>
    <p><label>Choose a day <input type="date" value={day} min={new Date().toISOString().slice(0, 10)} onChange={e => { setDay(e.target.value); setSlots([]); setSlot(''); }} required /></label>{' '}
      <button type="button" disabled={loadingSlots || !day} onClick={() => void findSlots().catch(e => setSlots([]))}>{loadingSlots ? 'Checking…' : 'Find available times'}</button></p>
    {slots.length > 0 ? <p><label>Available time ({timezone}) <select value={slot} onChange={e => setSlot(e.target.value)} required>
      {slots.map(value => <option key={value} value={value}>{new Intl.DateTimeFormat(undefined, { timeZone: timezone, hour: 'numeric', minute: '2-digit' }).format(new Date(value))}</option>)}
    </select></label></p> : <p>{loadingSlots ? 'Loading availability…' : 'Choose a day and check available times.'}</p>}
    <p><label><input name="smsConsent" type="checkbox" /> I agree to receive booking-related SMS messages. Message and data rates may apply.</label></p>
    <button disabled={busy || !slot}>Pay and book</button>{error && <p role="alert">{error}</p>}
  </form>;
}

export function OwnerActions({ plan, payoutsEnabled }: { plan: 'free' | 'pro'; payoutsEnabled: boolean }) {
  const { error, busy, run } = useAction();
  const go = (url: string, body?: unknown) => run(async () => { location.href = (await api(url, 'POST', body)).url; });
  return <section>
    <h2>Owner settings</h2>
    <button disabled={busy} onClick={() => go('/api/payouts')}>{payoutsEnabled ? 'Edit payout details' : 'Set up payouts'}</button>{' '}
    {plan === 'free' ? <button disabled={busy} onClick={() => go('/api/billing', { action: 'upgrade' })}>Upgrade to Pro</button>
      : <button disabled={busy} onClick={() => go('/api/billing', { action: 'manage' })}>Manage subscription</button>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
