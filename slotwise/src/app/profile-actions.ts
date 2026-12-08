'use server'

import { z } from 'zod'
import { back, explain, session } from '@/lib/act'

const personaSchema = z.enum(['doctor', 'consultant', 'fitness_coach', 'other_coach']).or(z.literal(''))
const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const profileSchema = z.object({
  name: z.string().trim().min(2).max(80),
  persona: personaSchema,
  start: z.string(),
  end: z.string(),
  tz: z.string().trim().max(64),
}).superRefine((value, ctx) => {
  const hasStart = value.start.length > 0
  const hasEnd = value.end.length > 0
  if (hasStart !== hasEnd) {
    ctx.addIssue({ code: 'custom', path: ['start'], message: 'Set both working-hour times, or leave both blank.' })
  }
  if (hasStart && (!timeSchema.safeParse(value.start).success || !timeSchema.safeParse(value.end).success)) {
    ctx.addIssue({ code: 'custom', path: ['start'], message: 'Enter valid working-hour times.' })
  }
  if (hasStart && value.start === value.end) {
    ctx.addIssue({ code: 'custom', path: ['end'], message: 'Working hours must have a start and end time.' })
  }
  if (hasStart) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: value.tz }).format()
    } catch {
      ctx.addIssue({ code: 'custom', path: ['tz'], message: 'Choose a valid time zone.' })
    }
  }
})

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

async function detectResume(file: File): Promise<string | null> {
  const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer())
  const is = (...signature: number[]) => signature.every((value, index) => bytes[index] === value)
  const name = file.name.toLowerCase()

  if (name.endsWith('.pdf') && is(0x25, 0x50, 0x44, 0x46, 0x2d)) return 'application/pdf'
  if (name.endsWith('.doc') && is(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)) return 'application/msword'
  if (name.endsWith('.docx') && is(0x50, 0x4b, 0x03, 0x04)) return DOCX
  return null
}

export async function saveMemberProfile(fd: FormData): Promise<never> {
  const parsed = profileSchema.safeParse({
    name: fd.get('name'),
    persona: fd.get('persona'),
    start: fd.get('start'),
    end: fd.get('end'),
    tz: fd.get('tz'),
  })
  if (!parsed.success) return back('/profile', 'err', parsed.error.issues[0]?.message ?? 'Check your profile details.')

  const { sb, user } = await session()
  if (!user) return back('/login?next=%2Fprofile', 'err', 'Sign in to update your profile.')

  const nextProfile = {
    full_name: parsed.data.name,
    persona: parsed.data.persona || null,
    work_start: parsed.data.start || null,
    work_end: parsed.data.end || null,
    work_tz: parsed.data.start ? parsed.data.tz : null,
  }

  // Read this member's current profile before any write or resume upload.
  const { data: current, error: readError } = await sb
    .from('member_profiles')
    .select('full_name, persona, work_start, work_end, work_tz')
    .eq('user_id', user.id)
    .maybeSingle()

  if (readError) return back('/profile', 'err', explain(readError))

  const candidate = fd.get('resume')
  const hasResume = candidate instanceof File && candidate.size > 0
  const currentTimeZone = current?.work_start ? (current.work_tz ?? 'UTC') : null
  const sameProfile =
    (current?.full_name ?? '').trim() === nextProfile.full_name &&
    (current?.persona ?? null) === nextProfile.persona &&
    (current?.work_start?.slice(0, 5) ?? null) === nextProfile.work_start &&
    (current?.work_end?.slice(0, 5) ?? null) === nextProfile.work_end &&
    currentTimeZone === nextProfile.work_tz

  if (sameProfile && !hasResume) {
    return back('/profile', 'ok', 'No changes to save.')
  }

  const fields: Record<string, unknown> = { ...nextProfile }

  if (hasResume && candidate instanceof File) {
    if (candidate.size > 5 * 1024 * 1024) return back('/profile', 'err', 'Resume must be 5 MB or smaller.')
    const contentType = await detectResume(candidate)
    if (!contentType) return back('/profile', 'err', 'Resume must be a valid PDF, DOC or DOCX file.')
    const safeName = candidate.name.replace(/[^\w .-]/g, '_').slice(0, 120) || 'resume'
    const path = `${user.id}/resume`
    const upload = await sb.storage.from('resumes').upload(path, candidate, {
      contentType,
      upsert: true,
      cacheControl: '3600',
    })
    if (upload.error) return back('/profile', 'err', 'Resume upload failed. Check the file and try again.')
    fields.resume_path = path
    fields.resume_name = safeName
  }

  // Update only the authenticated user's row; never update user_id or onboarded_at.
  const { data: updated, error: updateError } = await sb
    .from('member_profiles')
    .update(fields)
    .eq('user_id', user.id)
    .select('user_id')
    .maybeSingle()

  if (updateError) return back('/profile', 'err', explain(updateError))
  if (updated) return back('/profile', 'ok', 'Profile saved.')

  // First profile creation is an INSERT. A concurrent insert is retried only for this user.
  const { error: insertError } = await sb.from('member_profiles').insert({ user_id: user.id, ...fields })
  if (!insertError) return back('/profile', 'ok', 'Profile saved.')

  if (insertError.code === '23505') {
    const { data: raced, error: retryError } = await sb
      .from('member_profiles')
      .update(fields)
      .eq('user_id', user.id)
      .select('user_id')
      .maybeSingle()
    if (!retryError && raced) return back('/profile', 'ok', 'Profile saved.')
    return back('/profile', 'err', explain(retryError ?? insertError))
  }

  return back('/profile', 'err', explain(insertError))
}
