'use client'

import Link from 'next/link'
import { useState } from 'react'
import { requestSession, sendMessage, toggleSave } from '@/app/member-actions'

export default function ProfileActions({ id, signedIn, saved }: { id: string; signedIn: boolean; saved: boolean }) {
  const [on, setOn] = useState(saved)
  const [text, setText] = useState('')
  const [before, setBefore] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [iso, setIso] = useState('')

  if (!signedIn) {
    return <div className="card"><h3>Sign in to message, schedule or save</h3><p className="mute">It only takes a minute.</p><Link className="btn blue" href={`/login?next=/booking/${id}`}>Sign in</Link></div>
  }

  async function save() {
    const next = !on
    setOn(next)
    const r = await toggleSave(id, next)
    if (!r.ok) setOn(!next)
  }

  async function polish() {
    setBusy(true); setErr('')
    const r = await fetch('/api/mimi', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'polish', messages: [{ role: 'user', content: text }] }) }).catch(() => null)
    const j = await r?.json().catch(() => ({}))
    setBusy(false)
    if (!r?.ok || !j.reply) return setErr(j?.error ?? 'Mimi is unavailable right now.')
    setBefore(text); setText(j.reply)
  }

  return (
    <div className="grid3" style={{ gridTemplateColumns: '1fr 1fr' }}>
      <form action={sendMessage} className="card stack">
        <h3>Send a message</h3>
        <input type="hidden" name="id" value={id} />
        <textarea name="body" rows={7} required maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Hi, I would like to ask about…" />
        <div className="row">
          <button type="button" className="btn sm" disabled={busy || text.trim().length < 3} onClick={polish}>{busy ? 'Mimi is writing…' : '✨ Polish with Mimi'}</button>
          {before !== null && <button type="button" className="btn sm ghost" onClick={() => { setText(before); setBefore(null) }}>Undo</button>}
          <span className="spacer" /><span className="mute small">{text.length}/2000</span>
        </div>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn blue" disabled={!text.trim()}>Send message</button>
      </form>

      <div className="stack" style={{ display: 'grid', gap: 18, alignContent: 'start' }}>
        <form action={requestSession} className="card stack">
          <h3>Schedule a session</h3>
          <input type="hidden" name="id" value={id} /><input type="hidden" name="start" value={iso} />
          <label className="field">Date and time (your local time)
            <input type="datetime-local" required onChange={(e) => setIso(e.target.value ? new Date(e.target.value).toISOString() : '')} />
          </label>
          <textarea name="note" rows={2} maxLength={500} placeholder="Anything they should know? (optional)" />
          <button className="btn blue" disabled={!iso}>Request session</button>
        </form>
        <button className="btn" onClick={save} aria-pressed={on}>{on ? '★ Saved to your profiles' : '☆ Save this profile'}</button>
      </div>
    </div>
  )
}
