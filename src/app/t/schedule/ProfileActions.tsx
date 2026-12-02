'use client';

import { useState } from 'react';
import type { Professional } from './professionals';

export default function ProfileActions({ profile }: { profile: Professional }) {
  const [mode, setMode] = useState<'message' | 'book' | null>(null);
  const [sent, setSent] = useState(false);

  function close() { setMode(null); setSent(false); }

  return <>
    <div className="profile-actions">
      <button type="button" className="button button-secondary" onClick={() => setMode('message')}>Message</button>
      <button type="button" className="button button-primary" onClick={() => setMode('book')}>Book</button>
    </div>
    {mode && <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
      <section className="action-modal" role="dialog" aria-modal="true" aria-labelledby="action-title">
        <button type="button" className="modal-close" aria-label="Close" onClick={close}>×</button>
        {!sent ? <>
          <p className="eyebrow">DEMO INTERACTION</p>
          <h2 id="action-title">{mode === 'message' ? `Message ${profile.name}` : `Book a session with ${profile.name}`}</h2>
          <p className="muted">{mode === 'message' ? 'This sample conversation is not sent to a real person.' : `Demo session · ₹${profile.price} · 30 minutes`}</p>
          {mode === 'message' ? <label className="field-label">Your message<textarea rows={4} placeholder="Write a short message…" /></label> : <div className="form-grid">
            <label className="field-label">Choose a date<input type="date" /></label>
            <label className="field-label">Available time<select defaultValue=""><option value="" disabled>Select a time</option><option>10:00 AM</option><option>12:30 PM</option><option>3:00 PM</option><option>5:30 PM</option></select></label>
          </div>}
          <button type="button" className="button button-primary button-wide" onClick={() => setSent(true)}>{mode === 'message' ? 'Send demo message' : 'Confirm demo booking'}</button>
          <p className="fine-print">Demo only. No message is delivered and no appointment, payment or calendar event is created.</p>
        </> : <>
          <p className="success-mark">✓</p>
          <h2 id="action-title">{mode === 'message' ? 'Demo message ready' : 'Demo booking confirmed'}</h2>
          <p className="muted">{mode === 'message' ? 'Your sample message flow worked.' : 'Your sample booking flow worked.'} Nothing was sent or booked in the real world.</p>
          <button type="button" className="button button-primary button-wide" onClick={close}>Close</button>
        </>}
      </section>
    </div>}
  </>;
}
