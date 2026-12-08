'use client'

import { useState } from 'react'
import { saveMemberProfile } from '@/app/profile-actions'

type InitialProfile = {
  fullName: string
  persona: string
  start: string
  end: string
  timeZone: string
}

function hasProfileChanges(form: HTMLFormElement, initial: InitialProfile): boolean {
  const values = new FormData(form)
  const name = String(values.get('name') ?? '').trim()
  const persona = String(values.get('persona') ?? '')
  const start = String(values.get('start') ?? '')
  const end = String(values.get('end') ?? '')
  const timeZone = start ? String(values.get('tz') ?? '').trim() : null
  const initialTimeZone = initial.start ? initial.timeZone.trim() : null
  const resume = values.get('resume')
  const hasResume = resume instanceof File && resume.size > 0

  return hasResume ||
    name !== initial.fullName.trim() ||
    persona !== initial.persona ||
    start !== initial.start ||
    end !== initial.end ||
    timeZone !== initialTimeZone
}

export default function ProfileForm({
  initial,
  children,
}: {
  initial: InitialProfile
  children: React.ReactNode
}) {
  const [changed, setChanged] = useState(false)

  return (
    <form
      action={saveMemberProfile}
      className="panel stack"
      encType="multipart/form-data"
      onChange={(event) => setChanged(hasProfileChanges(event.currentTarget, initial))}
    >
      {children}
      <div className="row">
        <button className="btn blue" type="submit" disabled={!changed}>
          Save profile
        </button>
        <a className="btn ghost" href="/booking">Back to exploring</a>
      </div>
      {!changed && <p className="mute small" aria-live="polite">No changes to save.</p>}
    </form>
  )
}
