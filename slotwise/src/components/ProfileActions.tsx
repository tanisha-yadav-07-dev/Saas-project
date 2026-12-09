'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { requestSession, sendMessage, toggleSave } from '@/app/member-actions'

type PolishTone = 'professional' | 'friendly' | 'short' | 'smart'

const TONES: { value: PolishTone; label: string; detail: string }[] = [
  { value: 'professional', label: 'Professional', detail: 'Polished and respectful' },
  { value: 'friendly', label: 'Friendly', detail: 'Warm and approachable' },
  { value: 'short', label: 'Short', detail: 'Concise and clear' },
  { value: 'smart', label: 'Smart', detail: 'Confident and articulate' },
]

export default function ProfileActions({ id, signedIn, saved }: { id: string; signedIn: boolean; saved: boolean }) {
  const [on, setOn] = useState(saved)
  const [text, setText] = useState('')
  const [before, setBefore] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [iso, setIso] = useState('')
  const [toneMenuOpen, setToneMenuOpen] = useState(false)
  const [selectedTone, setSelectedTone] = useState<PolishTone | null>(null)
  const toneWrapRef = useRef<HTMLDivElement>(null)
  const toneButtonRef = useRef<HTMLButtonElement>(null)
  const toneMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!toneMenuOpen) return

    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !toneWrapRef.current?.contains(event.target)) {
        setToneMenuOpen(false)
      }
    }
    const moveWithinMenu = (event: KeyboardEvent) => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
      const items = Array.from(toneMenuRef.current?.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]') ?? [])
      if (!items.length) return
      event.preventDefault()
      const current = items.indexOf(document.activeElement as HTMLButtonElement)
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : event.key === 'ArrowDown' ? (current + 1 + items.length) % items.length : (current <= 0 ? items.length - 1 : current - 1)
      items[next].focus()
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setToneMenuOpen(false)
        toneButtonRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', closeOnOutsidePointer)
    document.addEventListener('keydown', closeOnEscape)
    toneMenuRef.current?.addEventListener('keydown', moveWithinMenu)
    toneMenuRef.current?.querySelector<HTMLButtonElement>('button[role="menuitem"]')?.focus()
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer)
      document.removeEventListener('keydown', closeOnEscape)
      toneMenuRef.current?.removeEventListener('keydown', moveWithinMenu)
    }
  }, [toneMenuOpen])

  if (!signedIn) {
    return <div className="card"><h3>Sign in to message, schedule or save</h3><p className="mute">It only takes a minute.</p><Link className="btn blue" href={`/login?next=/booking/${id}`}>Sign in</Link></div>
  }

  async function save() {
    const next = !on
    setOn(next)
    const r = await toggleSave(id, next)
    if (!r.ok) setOn(!next)
  }

  async function polish(tone: PolishTone) {
    const draft = text.trim()
    if (draft.length < 3 || busy) return

    setToneMenuOpen(false)
    toneButtonRef.current?.focus()
    setBusy(true)
    setErr('')

    try {
      const r = await fetch('/api/mimi', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: 'polish', draft, tone }),
        cache: 'no-store',
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || typeof j.reply !== 'string' || !j.reply.trim()) {
        setErr(typeof j.error === 'string' ? j.error : 'Mimi could not polish this draft. Your original message is unchanged.')
        return
      }

      setBefore(text)
      setText(j.reply.trim())
      setSelectedTone(tone)
    } catch {
      setErr('Mimi is unavailable right now. Your original message is unchanged.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid3" style={{ gridTemplateColumns: '1fr 1fr' }}>
      <form action={sendMessage} className="card stack">
        <h3>Send a message</h3>
        <input type="hidden" name="id" value={id} />
        <textarea name="body" rows={7} required maxLength={2000} value={text} disabled={busy} onChange={(e) => setText(e.target.value)} placeholder="Hi, I would like to ask about…" />
        <div className="row polish-controls">
          <div ref={toneWrapRef} className={`polish-menu-wrap${toneMenuOpen ? ' open' : ''}`}>
            <button
              type="button"
              ref={toneButtonRef}
              className="btn sm"
              disabled={busy || text.trim().length < 3}
              aria-haspopup="menu"
              aria-controls="profile-message-tone-menu"
              aria-expanded={toneMenuOpen}
              onClick={() => setToneMenuOpen((open) => !open)}
            >
              {busy ? 'Mimi is polishing…' : '✨ Polish with Mimi'}
              <span aria-hidden="true">⌄</span>
            </button>
            {toneMenuOpen && (
              <div ref={toneMenuRef} id="profile-message-tone-menu" className="polish-menu" role="menu" aria-label="Choose a writing tone">
                <div className="polish-menu-title">Choose a tone</div>
                {TONES.map((tone) => (
                  <button
                    key={tone.value}
                    type="button"
                    role="menuitem"
                    className="polish-menu-option"
                    onClick={() => void polish(tone.value)}
                  >
                    <span>
                      <b>{tone.label}</b>
                      <small>{tone.detail}</small>
                    </span>
                    {selectedTone === tone.value && <span className="polish-selected" aria-label="Last used tone">✓</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
          {before !== null && <button type="button" className="btn sm ghost" disabled={busy} onClick={() => { setText(before); setBefore(null); setSelectedTone(null); setErr('') }}>Undo</button>}
          <span className="spacer" /><span className="mute small">{text.length}/2000</span>
        </div>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn blue" disabled={!text.trim() || busy}>Send message</button>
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
