'use client'

import { useOptimistic, useState, useTransition, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { saveMemberProfile } from '@/app/profile-actions'

type ProfileCache = {
  full_name: string
  persona: string
  work_start: string | null
  work_end: string | null
  work_tz: string | null
  resume_path: string | null
  resume_name: string | null
}

const PERSONAS = [
  { value: 'doctor', label: 'Doctor' },
  { value: 'consultant', label: 'Consultant' },
  { value: 'fitness_coach', label: 'Fitness coach' },
  { value: 'other_coach', label: 'Other coach' },
]

export default function ProfileForm({
  userId,
  initialProfile,
  signedResumeUrl,
}: {
  userId: string
  initialProfile: ProfileCache
  signedResumeUrl: string | null
}) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const profileKey = ['member-profile', userId] as const
  const { data: cachedProfile } = useQuery({
    queryKey: profileKey,
    queryFn: async () => initialProfile,
    initialData: initialProfile,
    staleTime: Infinity,
  })
  const [optimisticProfile, applyOptimistic] = useOptimistic(
    cachedProfile,
    (current, update: Partial<ProfileCache>) => ({ ...current, ...update }),
  )
  const [pending, startTransition] = useTransition()
  const [saveError, setSaveError] = useState('')
  const [saved, setSaved] = useState(false)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const start = String(formData.get('start') ?? '')
    const file = formData.get('resume')
    const patch: Partial<ProfileCache> = {
      full_name: String(formData.get('name') ?? ''),
      persona: String(formData.get('persona') ?? ''),
      work_start: start || null,
      work_end: String(formData.get('end') ?? '') || null,
      work_tz: start ? String(formData.get('tz') ?? '') : null,
    }
    if (file instanceof File && file.size > 0) {
      patch.resume_path = `${userId}/resume`
      patch.resume_name = file.name.replace(/[^\\w .-]/g, '_').slice(0, 120) || 'resume'
    }

    startTransition(async () => {
      const previous = queryClient.getQueryData<ProfileCache>(profileKey) ?? initialProfile
      applyOptimistic(patch)
      queryClient.setQueryData<ProfileCache>(profileKey, { ...previous, ...patch })
      setSaveError('')
      setSaved(false)

      try {
        const result = await saveMemberProfile(formData)
        if (!result.ok) {
          queryClient.setQueryData(profileKey, previous)
          setSaveError(result.error)
          return
        }
        setSaved(true)
        router.refresh()
      } catch {
        queryClient.setQueryData(profileKey, previous)
        setSaveError('Could not save your profile. Check your connection and try again.')
      }
    })
  }

  return (
    <form onSubmit={submit} className="panel stack" encType="multipart/form-data">
      <label className="field">Full name
        <input name="name" required minLength={2} maxLength={80} defaultValue={initialProfile.full_name} autoComplete="name" />
      </label>

      <label className="field">Profession
        <select name="persona" defaultValue={initialProfile.persona}>
          <option value="">Choose later</option>
          {PERSONAS.map((persona) => <option key={persona.value} value={persona.value}>{persona.label}</option>)}
        </select>
      </label>

      <div>
        <h3>Working hours</h3>
        <p className="mute small">Optional. Leave both times blank if you do not want to set working hours yet.</p>
        <div className="grid3" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))' }}>
          <label className="field">From
            <input type="time" name="start" defaultValue={initialProfile.work_start?.slice(0, 5) ?? ''} />
          </label>
          <label className="field">To
            <input type="time" name="end" defaultValue={initialProfile.work_end?.slice(0, 5) ?? ''} />
          </label>
          <label className="field">Time zone
            <input name="tz" defaultValue={initialProfile.work_tz ?? 'UTC'} maxLength={64} placeholder="Asia/Kolkata" />
          </label>
        </div>
      </div>

      <p className="mute small" aria-live="polite">Preview: {optimisticProfile.full_name || 'Your name'}{optimisticProfile.persona ? ` · ${PERSONAS.find((item) => item.value === optimisticProfile.persona)?.label ?? 'Professional'}` : ''}</p>

      <div>
        <h3>Resume</h3>
        <p className="mute small">Optional. Private to your account. PDF, DOC or DOCX, up to 5 MB.</p>
        {optimisticProfile.resume_name && (
          <p className="small">
            Current file: <b>{optimisticProfile.resume_name}</b>
            {signedResumeUrl && <> · <a className="view" href={signedResumeUrl} target="_blank" rel="noopener noreferrer">Open securely</a></>}
          </p>
        )}
        <label className="field">Upload or replace resume
          <input type="file" name="resume" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" />
        </label>
      </div>

      <div className="row">
        <button className="btn blue" type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Save profile'}
        </button>
        <a className="btn ghost" href="/booking">Back to exploring</a>
        <span className="mute small" role={saveError ? 'alert' : 'status'} aria-live="polite">
          {pending ? 'Changes are previewed immediately while they sync.' : saveError || (saved ? 'Profile saved.' : '')}
        </span>
      </div>
    </form>
  )
}
