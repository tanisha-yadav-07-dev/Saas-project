'use client'

import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { completeProfile, finishOnboarding } from '@/app/member-actions'

const PERSONAS = [
  { id: 'doctor', icon: '🧑‍⚕️', label: 'Doctor', hint: 'Clinic or medical practice' },
  { id: 'consultant', icon: '💼', label: 'Consultant', hint: 'Strategy, finance, legal, ops' },
  { id: 'fitness_coach', icon: '🏋️', label: 'Fitness coach', hint: 'Training, yoga, nutrition' },
  { id: 'other_coach', icon: '🎯', label: 'Other coach', hint: 'Career, life, speaking' },
]
const OK = /\.(pdf|docx?)$/i

export default function Onboarding({ defaultName }: { defaultName: string }) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [step, setStep] = useState(0)
  const [persona, setPersona] = useState('')
  const [name, setName] = useState(defaultName)
  const [from, setFrom] = useState('09:00')
  const [to, setTo] = useState('17:00')
  const [file, setFile] = useState<File | null>(null)
  const [over, setOver] = useState(false)
  const [error, setError] = useState('')
  const [pending, run] = useTransition()

  function pick(f?: File | null) {
    if (!f) return
    if (!OK.test(f.name)) return setError('Upload a PDF, DOC or DOCX file.')
    if (f.size > 5 * 1024 * 1024) return setError('Resume must be 5 MB or smaller.')
    setError(''); setFile(f)
  }

  function save() {
    const fd = new FormData()
    fd.set('persona', persona); fd.set('name', name); fd.set('start', from); fd.set('end', to)
    fd.set('tz', Intl.DateTimeFormat().resolvedOptions().timeZone)
    if (file) fd.set('resume', file)
    run(async () => {
      const r = await completeProfile(fd)
      if (r.ok) { setError(''); setStep(2) } else setError(r.error)
    })
  }

  function finish(dest?: string) {
    run(async () => {
      const result = await finishOnboarding()
      if (!result.ok) {
        setError(result.error)
        return
      }
      setError('')
      if (dest) router.push(dest)
      router.refresh()
    })
  }

  const first = name.trim().split(' ')[0]
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Make your experience ready">
      <div className="modal">
        <button type="button" className="onboarding-close" aria-label="Close onboarding" title="Close onboarding" disabled={pending} onClick={() => finish()}>
          <span aria-hidden="true">×</span>
        </button>
        <div className="dots" aria-hidden="true">{[0, 1, 2].map((i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div>

        {step === 0 && (
          <>
            <div className="eyebrow">Make your experience ready</div>
            <h2>What best describes you?</h2>
            <div className="opts">
              {PERSONAS.map((p) => (
                <button key={p.id} className={`opt ${persona === p.id ? 'on' : ''}`} aria-pressed={persona === p.id} onClick={() => setPersona(p.id)}>
                  <span>{p.icon}</span><b>{p.label}</b><small>{p.hint}</small>
                </button>
              ))}
            </div>
            <div className="row"><button className="btn blue" disabled={!persona} onClick={() => setStep(1)}>Continue</button>
              <button className="btn ghost" disabled={pending} onClick={() => finish()}>Skip for now</button></div>
          </>
        )}

        {step === 1 && (
          <>
            <div className="eyebrow">About you</div>
            <h2>Tell us a little more.</h2>
            <div className="stack" style={{ display: 'grid', gap: 16, marginTop: 18 }}>
              <label className="field">Full name
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" maxLength={80} autoFocus />
              </label>
              <div className="row" style={{ alignItems: 'end' }}>
                <label className="field" style={{ flex: 1 }}>Working time from<input type="time" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
                <label className="field" style={{ flex: 1 }}>to<input type="time" value={to} onChange={(e) => setTo(e.target.value)} /></label>
              </div>
              <div>
                <div className="field" style={{ marginBottom: 8 }}>Resume <span className="mute" style={{ fontWeight: 400 }}>(optional, PDF or Word, up to 5 MB)</span></div>
                <div className={`drop ${over ? 'over' : ''}`} role="button" tabIndex={0}
                  onClick={() => input.current?.click()} onKeyDown={(e) => e.key === 'Enter' && input.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
                  onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files[0]) }}>
                  {file ? <>📄 <b>{file.name}</b> · {(file.size / 1024).toFixed(0)} KB</> : <>Drag and drop your resume here, or <b>browse</b></>}
                </div>
                <input ref={input} type="file" hidden accept=".pdf,.doc,.docx" onChange={(e) => pick(e.target.files?.[0])} />
                {file && <button className="copy" onClick={() => setFile(null)}>Remove file</button>}
              </div>
            </div>
            <div className="row" style={{ marginTop: 22 }}>
              <button className="btn ghost" onClick={() => setStep(0)}>Back</button>
              <button className="btn blue" disabled={pending || name.trim().length < 2} onClick={save}>{pending ? 'Saving…' : 'Continue'}</button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div className="eyebrow">You are all set</div>
            <h2>Welcome{first ? `, ${first}` : ''}!</h2>
            <div className="welcome">
              <div><span>💬</span><p style={{ margin: 0 }}><b>Message</b><br /><span className="mute small" style={{ fontSize: 13 }}>Reach out to any professional.</span></p></div>
              <div><span>🗓️</span><p style={{ margin: 0 }}><b>Schedule</b><br /><span className="mute small" style={{ fontSize: 13 }}>Request a time that works for you.</span></p></div>
              <div><span>☆</span><p style={{ margin: 0 }}><b>Save profiles you like</b><br /><span className="mute small" style={{ fontSize: 13 }}>Come back to them in one tap.</span></p></div>
              <div><span>✨</span><p style={{ margin: 0 }}><b>Meet Mimi</b><br /><span className="mute small" style={{ fontSize: 13 }}>Your sidebar assistant that makes messages sound professional. Open or close it any time.</span></p></div>
            </div>
            <button className="btn blue" disabled={pending} onClick={() => finish('/booking')}>Start exploring</button>
          </>
        )}
        {error && <p className="err" role="alert">{error}</p>}
      </div>
    </div>
  )
}
