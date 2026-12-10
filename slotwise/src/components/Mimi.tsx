'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'

type Msg = { role: 'user' | 'assistant'; content: string }
const GREETING: Msg = { role: 'assistant', content: 'Hi, I am Mimi. Paste a draft and I will make it sound professional, or ask me how slotwise works.' }
const store = {
  get: () => { try { return localStorage.getItem('sw_tips') } catch { return null } },
  set: (v: string | null) => { try { v ? localStorage.setItem('sw_tips', v) : localStorage.removeItem('sw_tips') } catch {} },
}

export default function Mimi({ signedIn, tips }: { signedIn: boolean; tips: boolean }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [msgs, setMsgs] = useState<Msg[]>([GREETING])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)
  const [tour, setTour] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const openIt = () => setOpen(true)
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return setOpen(false)
      const t = e.target as HTMLElement
      if (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key.toLowerCase() === 'm') setOpen((o) => !o)
    }
    window.addEventListener('mimi:open', openIt)
    window.addEventListener('keydown', key)
    return () => { window.removeEventListener('mimi:open', openIt); window.removeEventListener('keydown', key) }
  }, [])

  useEffect(() => {
    if (!open) {
      returnFocus.current?.focus()
      return
    }

    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeButton.current?.focus()

    const trapFocus = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return
      const panel = document.getElementById('mimi-assistant-panel')
      const focusable = panel?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), textarea:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])')
      const items = Array.from(focusable ?? []).filter((item) => item.getClientRects().length > 0)
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', trapFocus)
    return () => document.removeEventListener('keydown', trapFocus)
  }, [open])

  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [msgs, open])
  useEffect(() => {
    if (!tips || store.get() === 'done') return
    const t = setTimeout(() => setTour(true), 800)
    return () => clearTimeout(t)
  }, [tips])

  async function copyMessage(content: string, index: number) {
    try {
      await navigator.clipboard.writeText(content)
      setCopiedIndex(index)
    } catch {
      setCopiedIndex(null)
    }
  }

  async function send(content: string) {
    const next = [...msgs, { role: 'user' as const, content }]
    setMsgs(next); setText(''); setBusy(true)
    const history = next.slice(1, -1).slice(-7)
    const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message: content, history, pagePath: pathname || '/' }) }).catch(() => null)
    const j = await r?.json().catch(() => ({}))
    setMsgs((m) => [...m, { role: 'assistant', content: r?.ok && j.reply ? j.reply : j?.error ?? 'Mimi is unavailable right now.' }])
    setBusy(false)
  }

  return (
    <>
      <button className="mimi-fab" data-tour="mimi" aria-expanded={open} aria-label="Open or close the Mimi assistant" onClick={() => setOpen((o) => !o)}>
        <span>M</span>Mimi<kbd>M</kbd>
      </button>

      {open && <button className="mimi-backdrop" type="button" aria-label="Close Mimi assistant" onClick={() => setOpen(false)} />}
      <aside id="mimi-assistant-panel" className={`mimi ${open ? 'open' : ''}`} role="dialog" aria-modal="true" aria-hidden={!open} aria-label="Mimi assistant">
        <header>
          <div className="avatar">M</div>
          <div><h3>Mimi</h3><div className="mute small">Your writing assistant</div></div>
          <button ref={closeButton} className="x" aria-label="Close sidebar" onClick={() => setOpen(false)}>✕</button>
        </header>
        <div className="mimi-body">
          {msgs.map((m, i) => (
            <div key={i} className={`msg ${m.role}`}>
              {m.content}
              {m.role === 'assistant' && i > 0 && (
                <button
                  className="copy"
                  type="button"
                  onClick={() => copyMessage(m.content, i)}
                  aria-label={copiedIndex === i ? 'Copied message' : 'Copy message'}
                  title={copiedIndex === i ? 'Copied' : 'Copy message'}
                >
                  {copiedIndex === i ? (
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg>
                  ) : (
                    <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" /></svg>
                  )}
                </button>
              )}
            </div>
          ))}
          {busy && <div className="msg assistant">Thinking…</div>}
          <div ref={end} />
        </div>
        <footer>
          {signedIn ? (
            <>
              <div className="qchips">
                <button onClick={() => setText('Please make this message professional:\n\n')}>Make my message professional</button>
                <button onClick={() => send('How do I book a session on slotwise?')}>How do I book?</button>
                <button onClick={() => { setOpen(false); store.set(null); setTour(true) }}>Show me the tips</button>
              </div>
              <form className="ask" onSubmit={(e) => { e.preventDefault(); if (text.trim() && !busy) send(text.trim()) }}>
                <textarea rows={2} value={text} maxLength={500} placeholder="Ask Mimi, or paste a draft to polish…" onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (text.trim() && !busy) send(text.trim()) } }} />
                <button className="btn blue sm" disabled={busy || !text.trim()}>Send</button>
              </form>
            </>
          ) : <a className="btn blue" href="/login?next=/booking">Sign in to chat with Mimi</a>}
        </footer>
      </aside>

      {tour && <Tour onDone={() => { store.set('done'); setTour(false) }} />}
    </>
  )
}

const STEPS = [
  { sel: '[data-tour=mimi]', at: 'above', title: 'Meet Mimi', text: 'Open or close your sidebar assistant any time with this button, or press M. Mimi makes your messages sound professional.' },
  { sel: '[data-tour=search]', at: 'below', title: 'Search and filter', text: 'Find people by name, specialty or city, then narrow by category.' },
  { sel: '[data-tour=nav-scheduled]', at: 'below', title: 'Your schedule', text: 'Requested sessions, saved profiles and messages live here.' },
  { sel: '[data-tour=nav-help]', at: 'below', title: 'Need a hand?', text: 'Help reopens Mimi whenever you need it. You can replay these tips from there.' },
] as const

function Tour({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0)
  const [box, setBox] = useState<React.CSSProperties | null>(null)
  const s = STEPS[i]

  useLayoutEffect(() => {
    const el = document.querySelector<HTMLElement>(s.sel)
    if (!el) { i + 1 < STEPS.length ? setI(i + 1) : onDone(); return }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    el.classList.add('tour-ring')
    const r = el.getBoundingClientRect()
    const left = Math.max(12, Math.min(r.left, window.innerWidth - 330))
    setBox(s.at === 'above' ? { bottom: window.innerHeight - r.top + 14, right: Math.max(12, window.innerWidth - r.right) } : { top: r.bottom + 14, left })
    return () => el.classList.remove('tour-ring')
  }, [i]) // eslint-disable-line react-hooks/exhaustive-deps

  const next = () => (i + 1 < STEPS.length ? setI(i + 1) : onDone())
  return (
    <>
      <div className="veil" onClick={onDone} />
      {box && (
        <div className="tip" style={box} role="dialog" aria-label={s.title}>
          <div className="step">TIP {i + 1} OF {STEPS.length}</div>
          <h4>{s.title}</h4><p>{s.text}</p>
          <button className="btn blue" onClick={next}>{i + 1 < STEPS.length ? 'Got it!' : 'Done'}</button>
          <button className="skip" onClick={onDone}>Skip all tips</button>
        </div>
      )}
    </>
  )
}
