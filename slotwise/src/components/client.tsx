'use client'

import { useEffect, useState } from 'react'

/** GDPR: analytics are rendered by the server only when this cookie says "all". Reloading drops anything already loaded. */
export function CookieBanner({ initial }: { initial?: string }) {
  const [open, setOpen] = useState(!initial)
  const choose = (v: 'all' | 'essential_only') => {
    document.cookie = `cookie_consent=${v}; Max-Age=31536000; Path=/; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`
    location.reload()
  }
  if (!open) return <button className="consent-reopen" onClick={() => setOpen(true)}>Cookie settings</button>
  return (
    <div className="consent" role="dialog" aria-label="Cookie consent">
      <p>We use essential cookies to keep you signed in. Analytics stay off unless you accept.</p>
      <div className="row">
        <button className="btn sm ghost" onClick={() => choose('essential_only')}>Essential only</button>
        <button className="btn sm blue" onClick={() => choose('all')}>Accept all</button>
      </div>
    </div>
  )
}

/** Timestamps are stored in UTC and only converted to the visitor's timezone here, in the browser. */
export function LocalTime({ iso }: { iso: string }) {
  const [text, setText] = useState('')
  useEffect(() => setText(new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })), [iso])
  return <time dateTime={iso}>{text || `${iso.slice(0, 16).replace('T', ' ')} UTC`}</time>
}

export function SlotPicker({ action, resource, slug }: { action: (fd: FormData) => Promise<void>; resource: string; slug: string }) {
  const [iso, setIso] = useState('')
  return (
    <form action={action} className="row">
      <input type="hidden" name="resource" value={resource} />
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="start" value={iso} />
      <input type="datetime-local" required onChange={(e) => setIso(e.target.value ? new Date(e.target.value).toISOString() : '')} />
      <button className="btn sm blue" disabled={!iso}>Request slot</button>
    </form>
  )
}
