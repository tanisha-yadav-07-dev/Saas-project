'use client';

import { useEffect, useRef, useState } from 'react';

type Pixel = { category: 'analytics' | 'marketing'; src: string };
type Consent = { analytics: boolean; marketing: boolean };

function readConsent(): Consent | null {
  const m = document.cookie.match(/(?:^|; )cookie_consent=([^;]+)/);
  if (!m) return null;
  try {
    const v = JSON.parse(decodeURIComponent(m[1]));
    return { analytics: v.analytics === true, marketing: v.marketing === true };
  } catch {
    return null;
  }
}

function saveConsent(c: Consent) {
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `cookie_consent=${encodeURIComponent(JSON.stringify(c))}; Max-Age=15552000; Path=/; SameSite=Lax${secure}`;
}

/** No tracking script is rendered server-side or loaded until the visitor opts in per category. */
export default function CookieBanner({ pixels }: { pixels: Pixel[] }) {
  const [ready, setReady] = useState(false);
  const [consent, setConsent] = useState<Consent | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Consent>({ analytics: false, marketing: false });
  const loaded = useRef(new Set<string>());

  useEffect(() => {
    setConsent(readConsent());
    setReady(true);
  }, []);

  useEffect(() => {
    if (!consent) return;
    for (const p of pixels) {
      if (!consent[p.category] || loaded.current.has(p.src)) continue;
      loaded.current.add(p.src);
      const s = document.createElement('script');
      s.src = p.src;
      s.async = true;
      document.head.appendChild(s);
    }
  }, [consent, pixels]);

  const choose = (next: Consent) => {
    const prev = consent;
    saveConsent(next);
    setConsent(next);
    setOpen(false);
    // Withdrawing consent must stop already-running scripts, so reload without them.
    if (prev && (prev.analytics && !next.analytics || prev.marketing && !next.marketing)) location.reload();
  };

  if (!ready) return null;
  if (consent && !open) {
    return (
      <button onClick={() => { setDraft(consent); setOpen(true); }} style={{ marginTop: '2rem' }}>
        Cookie settings
      </button>
    );
  }

  return (
    <div role="dialog" aria-label="Cookie consent" style={{ border: '1px solid #ccc', padding: '1rem', marginTop: '2rem' }}>
      <p>We use essential cookies to run this page. With your permission we also use analytics and marketing cookies.</p>
      <label><input type="checkbox" checked disabled /> Essential (always on)</label><br />
      <label><input type="checkbox" checked={draft.analytics} onChange={(e) => setDraft({ ...draft, analytics: e.target.checked })} /> Analytics</label><br />
      <label><input type="checkbox" checked={draft.marketing} onChange={(e) => setDraft({ ...draft, marketing: e.target.checked })} /> Marketing</label>
      <div style={{ marginTop: '.75rem', display: 'flex', gap: '.5rem' }}>
        <button onClick={() => choose({ analytics: false, marketing: false })}>Reject non-essential</button>
        <button onClick={() => choose(draft)}>Save choices</button>
        <button onClick={() => choose({ analytics: true, marketing: true })}>Accept all</button>
      </div>
    </div>
  );
}
