'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { FormEvent } from 'react'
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

  const saveMutation = useMutation({
    mutationFn: async (formData: FormData) => {
      const result = await saveMemberProfile(formData)
      if (!result.ok) throw new Error(result.error)
      return result
    },
    onMutate: async (formData) => {
      await queryClient.cancelQueries({ queryKey: profileKey })
      const previous = queryClient.getQueryData<ProfileCache>(profileKey)
      queryClient.setQueryData<ProfileCache>(profileKey, (current) => ({
        ...(current ?? initialProfile),
        full_name: String(formData.get('name') ?? ''),
        persona: String(formData.get('persona') ?? ''),
        work_start: String(formData.get('start') ?? '') || null,
        work_end: String(formData.get('end') ?? '') || null,
        work_tz: String(formData.get('start') ?? '') ? String(formData.get('tz') ?? '') : null,
      }))
      return { previous }
    },
    onError: (_error, _formData, context) => {
      if (context?.previous) queryClient.setQueryData(profileKey, context.previous)
    },
    onSuccess: () => {
      router.refresh()
    },
  })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    saveMutation.mutate(new FormData(event.currentTarget))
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

      <p className="mute small" aria-live="polite">Preview: {cachedProfile.full_name || 'Your name'}{cachedProfile.persona ? ` · ${PERSONAS.find((item) => item.value === cachedProfile.persona)?.label ?? 'Professional'}` : ''}</p>

      <div>
        <h3>Resume</h3>
        <p className="mute small">Optional. Private to your account. PDF, DOC or DOCX, up to 5 MB.</p>
        {initialProfile.resume_name && (
          <p className="small">
            Current file: <b>{initialProfile.resume_name}</b>
            {signedResumeUrl && <> · <a className="view" href={signedResumeUrl} target="_blank" rel="noopener noreferrer">Open securely</a></>}
          </p>
        )}
        <label className="field">Upload or replace resume
          <input type="file" name="resume" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" />
        </label>
      </div>

      <div className="row">
        <button className="btn blue" type="submit" disabled={saveMutation.isPending}>
          {saveMutation.isPending ? 'Saving…' : 'Save profile'}
        </button>
        <a className="btn ghost" href="/booking">Back to exploring</a>
        <span className="mute small" role={saveMutation.isError ? 'alert' : 'status'} aria-live="polite">
          {saveMutation.isPending ? 'Your changes are shown immediately while they sync.' : saveMutation.isSuccess ? 'Profile saved.' : saveMutation.error instanceof Error ? saveMutation.error.message : ''}
        </span>
      </div>
    </form>
  )
}
