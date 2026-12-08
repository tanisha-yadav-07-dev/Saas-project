'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { completeProfile, finishOnboarding } from '@/app/member-actions'

export default function Onboarding({ defaultName }: { defaultName: string }) {
  const router = useRouter()
  const [name, setName] = useState(defaultName)
  const [error, setError] = useState('')
  const [dismissed, setDismissed] = useState(false)
  const [saved, setSaved] = useState(false)
  const [pending, run] = useTransition()

  function save() {
    const fd = new FormData()
    fd.set('name', name)
    run(async () => {
      const result = await completeProfile(fd)
      if (!result.ok) {
        setError(result.error)
        return
      }
      setError('')
      setSaved(true)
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

  if (dismissed) return null

  const first = name.trim().split(/\\s+/)[0]
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Complete your profile">
      <div className="modal">
        <button
          type="button"
          className="onboarding-close"
          aria-label="Close onboarding"
          title="Close onboarding"
          disabled={pending}
          onClick={() => setDismissed(true)}
        >
          <span aria-hidden="true">×</span>
        </button>
        {!saved ? (
          <>
            <div className="eyebrow">One required detail</div>
            <h2>What is your full name?</h2>
            <p className="mute">Your full name is required. You can add your profession, working hours and resume later from your profile.</p>
            <label className="field">
              Full name
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Your full name"
                maxLength={80}
                autoComplete="name"
                autoFocus
                required
              />
            </label>
            <div className="row" style={{ marginTop: 22 }}>
              <button className="btn blue" disabled={pending || name.trim().length < 2} onClick={save}>
                {pending ? 'Saving…' : 'Continue'}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="eyebrow">You are all set</div>
            <h2>Welcome{first ? `, ${first}` : ''}!</h2>
            <div className="welcome">
              <div><span>💬</span><p style={{ margin: 0 }}><b>Message</b><br /><span className="mute small" style={{ fontSize: 13 }}>Reach out to any professional.</span></p></div>
              <div><span>🗓️</span><p style={{ margin: 0 }}><b>Schedule</b><br /><span className="mute small" style={{ fontSize: 13 }}>Request a time that works for you.</span></p></div>
              <div><span>☆</span><p style={{ margin: 0 }}><b>Save profiles you like</b><br /><span className="mute small" style={{ fontSize: 13 }}>Come back to them in one tap.</span></p></div>
              <div><span>✨</span><p style={{ margin: 0 }}><b>Meet Mimi</b><br /><span className="mute small" style={{ fontSize: 13 }}>Your sidebar assistant that makes messages sound professional. Open or close it any time.</span></p></div>
            </div>
            <button className="btn blue" disabled={pending} onClick={() => finish('/booking')}>
              {pending ? 'Finishing…' : 'Start exploring'}
            </button>
          </>
        )}
        {error && <p className="err" role="alert">{error}</p>}
      </div>
    </div>
  )
}
