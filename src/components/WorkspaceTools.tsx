'use client';

import { useState, type FormEvent } from 'react';

type Booking = { id: string; client_name: string; client_email: string; client_phone: string | null; starts_at: string; duration_minutes?: number; status: string };

async function request(url: string, method = 'GET', body?: unknown) {
  const response = await fetch(url, { method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Request failed');
  return data;
}

export default function WorkspaceTools({ bookings }: { bookings: Booking[] }) {
  const [q, setQ] = useState('');
  const [matches, setMatches] = useState<Booking[]>([]);
  const [selected, setSelected] = useState(bookings[0]?.id ?? '');
  const [message, setMessage] = useState('');
  const [subject, setSubject] = useState('A message about your booking');
  const [channel, setChannel] = useState<'email' | 'sms'>('email');
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [chatReply, setChatReply] = useState('');
  const [events, setEvents] = useState<Booking[]>([]);
  const [day, setDay] = useState(new Date().toISOString().slice(0, 10));
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [smsConsent, setSmsConsent] = useState(false);
  const [newWhen, setNewWhen] = useState('');
  const [duration, setDuration] = useState(30);
  const [editingId, setEditingId] = useState('');

  async function search(e: FormEvent) {
    e.preventDefault(); setBusy(true); setFeedback('');
    try {
      const data = await request('/api/search?q=' + encodeURIComponent(q) + '&limit=50');
      setMatches(data.bookings); setFeedback(data.total + ' matching bookings');
    } catch (err) { setFeedback((err as Error).message); }
    finally { setBusy(false); }
  }

  async function loadCalendar() {
    setBusy(true); setFeedback('');
    try {
      const from = new Date(day + 'T00:00:00').toISOString();
      const to = new Date(day + 'T23:59:59').toISOString();
      const data = await request('/api/calendar?from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to));
      setEvents(data.events); setFeedback('Calendar loaded · ' + data.timezone);
    } catch (err) { setFeedback((err as Error).message); }
    finally { setBusy(false); }
  }

  async function createEvent(e: FormEvent) {
    e.preventDefault(); setBusy(true); setFeedback('');
    try {
      const payload = { clientName: newName, clientEmail: newEmail, clientPhone: newPhone || undefined, smsConsent, startsAt: new Date(newWhen).toISOString(), durationMinutes: duration };
      if (editingId) {
        await request('/api/calendar/' + editingId, 'PATCH', { startsAt: payload.startsAt, durationMinutes: duration });
        setEditingId(''); setFeedback('Appointment rescheduled.');
      } else {
        await request('/api/calendar', 'POST', payload); setFeedback('Appointment added to the internal calendar.');
      }
      setNewName(''); setNewEmail(''); setNewPhone(''); setNewWhen(''); setSmsConsent(false);
      await loadCalendar();
    } catch (err) { setFeedback((err as Error).message); }
    finally { setBusy(false); }
  }

  async function cancelEvent(id: string) {
    if (!confirm('Cancel this appointment?')) return;
    setBusy(true); setFeedback('');
    try { await request('/api/calendar/' + id, 'DELETE'); setFeedback('Appointment canceled.'); await loadCalendar(); }
    catch (err) { setFeedback((err as Error).message); }
    finally { setBusy(false); }
  }

  async function send(e: FormEvent) {
    e.preventDefault(); if (!selected) return;
    setBusy(true); setFeedback('');
    try {
      await request('/api/messages', 'POST', { bookingId: selected, channel, subject: channel === 'email' ? subject : undefined, body: message });
      setMessage(''); setFeedback(channel === 'email' ? 'Email accepted by Resend.' : 'SMS accepted by Twilio.');
    } catch (err) { setFeedback((err as Error).message); }
    finally { setBusy(false); }
  }

  async function makeSummary() {
    if (!selected) return;
    setBusy(true); setFeedback('Generating summary…'); setSummary('');
    try { const data = await request('/api/ai/summary', 'POST', { bookingId: selected }); setSummary(data.summary); setFeedback('Summary generated with xAI.'); }
    catch (err) { setFeedback((err as Error).message); }
    finally { setBusy(false); }
  }

  async function chat(e: FormEvent) {
    e.preventDefault(); setBusy(true); setFeedback('Asking Grok…'); setChatReply('');
    try {
      const data = await request('/api/ai/chat', 'POST', { message: chatInput, bookingId: selected || undefined });
      setChatReply(data.reply); setChatInput(''); setFeedback('xAI response received.');
    } catch (err) { setFeedback((err as Error).message); }
    finally { setBusy(false); }
  }

  return <section style={{ margin: '2rem 0', display: 'grid', gap: '1.5rem' }}>
    <section>
      <h2>Search bookings</h2>
      <form onSubmit={search}><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search client name or email" maxLength={120} /><button disabled={busy}>Search</button></form>
      {matches.length > 0 && <ul>{matches.map(b => <li key={b.id}><button type="button" onClick={() => setSelected(b.id)}>{b.client_name} · {b.client_email} · {new Date(b.starts_at).toLocaleString()}</button></li>)}</ul>}
    </section>

    <section>
      <h2>Internal calendar</h2>
      <label>Day <input type="date" value={day} onChange={e => setDay(e.target.value)} /></label>{' '}
      <button type="button" onClick={() => void loadCalendar()} disabled={busy}>Load day</button>
      <ul>{events.map(event => <li key={event.id}>
        {new Date(event.starts_at).toLocaleTimeString()} · {event.client_name} · {event.status}{' '}
        <button type="button" onClick={() => { setEditingId(event.id); setNewName(event.client_name); setNewEmail(event.client_email); setNewWhen(new Date(event.starts_at).toISOString().slice(0, 16)); setDuration(event.duration_minutes ?? 30); }}>Reschedule</button>{' '}
        <button type="button" onClick={() => void cancelEvent(event.id)} disabled={busy}>Cancel</button>
      </li>)}</ul>
      <h3>{editingId ? 'Reschedule appointment' : 'Add appointment'}</h3>
      <form onSubmit={createEvent} style={{ display: 'grid', gap: '.5rem', maxWidth: 420 }}>
        <input value={newName} onChange={e => setNewName(e.target.value)} placeholder="Client name" maxLength={100} required />
        <input type="email" value={newEmail} onChange={e => setNewEmail(e.target.value)} placeholder="Client email" required />
        {!editingId && <>
          <input type="tel" value={newPhone} onChange={e => setNewPhone(e.target.value)} placeholder="Phone (+countrycode...)" pattern="\\+[1-9][0-9]{7,14}" />
          <label><input type="checkbox" checked={smsConsent} onChange={e => setSmsConsent(e.target.checked)} /> Client explicitly agreed to booking-related SMS</label>
        </>}
        <input type="datetime-local" value={newWhen} onChange={e => setNewWhen(e.target.value)} required />
        <label>Duration <select value={duration} onChange={e => setDuration(Number(e.target.value))}><option value={15}>15 minutes</option><option value={30}>30 minutes</option><option value={45}>45 minutes</option><option value={60}>60 minutes</option><option value={90}>90 minutes</option></select></label>
        <button disabled={busy}>{editingId ? 'Save reschedule' : 'Add to calendar'}</button>
        {editingId && <button type="button" onClick={() => setEditingId('')}>Stop editing</button>}
      </form>
    </section>

    <section>
      <h2>Client messaging</h2>
      <label>Booking <select value={selected} onChange={e => setSelected(e.target.value)}><option value="">Select booking</option>{bookings.map(b => <option key={b.id} value={b.id}>{b.client_name} · {new Date(b.starts_at).toLocaleDateString()}</option>)}</select></label>
      <form onSubmit={send} style={{ display: 'grid', gap: '.5rem', maxWidth: 520, marginTop: '.5rem' }}>
        <label>Channel <select value={channel} onChange={e => setChannel(e.target.value as 'email' | 'sms')}><option value="email">Email (Resend)</option><option value="sms">SMS (Twilio — requires client consent)</option></select></label>
        {channel === 'email' && <input value={subject} onChange={e => setSubject(e.target.value)} maxLength={160} placeholder="Email subject" required />}
        <textarea value={message} onChange={e => setMessage(e.target.value)} maxLength={5000} rows={4} placeholder="Write a message to the selected client" required />
        <button disabled={busy || !selected}>Send message</button>
      </form>
      {channel === 'sms' && <small>SMS requires a saved phone number and explicit consent recorded at booking.</small>}
    </section>

    <section>
      <h2>AI booking summary</h2>
      <button type="button" onClick={() => void makeSummary()} disabled={busy || !selected}>Summarize selected booking with Grok</button>
      {summary && <p style={{ whiteSpace: 'pre-wrap' }}>{summary}</p>}
    </section>

    <section>
      <h2>Grok assistant</h2>
      <p>Ask a business operations question. Select a booking above to include its non-sensitive details as context.</p>
      <form onSubmit={chat} style={{ display: 'grid', gap: '.5rem', maxWidth: 520 }}>
        <textarea value={chatInput} onChange={e => setChatInput(e.target.value)} maxLength={3000} rows={3} placeholder="Ask Grok…" required />
        <button disabled={busy}>Ask Grok</button>
      </form>
      {chatReply && <p style={{ whiteSpace: 'pre-wrap' }}>{chatReply}</p>}
    </section>
    {feedback && <p role="status">{feedback}</p>}
  </section>;
}
