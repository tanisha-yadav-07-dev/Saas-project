'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { back, explain, session } from '@/lib/act'

type Result = { ok: true } | { ok: false; error: string }
const pid = z.string().regex(/^(doc|fit|coa|con)-[1-7]$/)
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

/** Never trust a filename or browser MIME type: read the file's own signature. */
async function resumeType(f: File) {
  const b = new Uint8Array(await f.slice(0, 5).arrayBuffer())
  const is = (...sig: number[]) => sig.every((v, i) => b[i] === v)
  if (is(0x25, 0x50, 0x44, 0x46, 0x2d)) return 'application/pdf'
  if (is(0xd0, 0xcf, 0x11, 0xe0) && /\.doc$/i.test(f.name)) return 'application/msword'
  if (is(0x50, 0x4b, 0x03, 0x04) && /\.docx$/i.test(f.name)) return DOCX
  return null
}

const details = z.object({
  persona: z.enum(['doctor', 'consultant', 'fitness_coach', 'other_coach']),
  name: z.string().trim().min(2).max(80),
  start: time,
  end: time,
  tz: z.string().max(64).refine((tz) => tz === 'UTC' || Intl.supportedValuesOf('timeZone').includes(tz)),
}).refine((d) => d.start !== d.end)

export async function completeProfile(fd: FormData): Promise<Result> {
  const p = details.safeParse(Object.fromEntries(fd))
  if (!p.success) return { ok: false, error: 'Check your name and working hours.' }
  const { sb, user } = await session()
  if (!user) return { ok: false, error: 'Please sign in again.' }

  // user_id is immutable for authenticated clients. Update only profile fields
  // the signed-in user is allowed to change; insert the owner key only on first creation.
  const profileFields: Record<string, unknown> = {
    persona: p.data.persona, full_name: p.data.name,
    work_start: p.data.start, work_end: p.data.end, work_tz: p.data.tz,
  }
  const file = fd.get('resume')
  if (file instanceof File && file.size > 0) {
    if (file.size > 5 * 1024 * 1024) return { ok: false, error: 'Resume must be 5 MB or smaller.' }
    const type = await resumeType(file)
    if (!type) return { ok: false, error: 'Upload a PDF, DOC or DOCX file.' }
    const path = `${user.id}/resume`
    const up = await sb.storage.from('resumes').upload(path, file, { contentType: type, upsert: true })
    if (up.error) return { ok: false, error: 'Resume upload failed. Try again.' }
    profileFields.resume_path = path
    profileFields.resume_name = file.name.replace(/[^\w .\-]/g, '_').slice(0, 120)
  }
  const { data: updated, error: updateError } = await sb
    .from('member_profiles')
    .update(profileFields)
    .eq('user_id', user.id)
    .select('user_id')
    .maybeSingle()
  if (updateError) return { ok: false, error: explain(updateError) }
  if (updated) return { ok: true }

  // First-time profile creation. The RLS INSERT policy binds user_id to auth.uid().
  const { error: insertError } = await sb.from('member_profiles').insert({ user_id: user.id, ...profileFields })
  if (!insertError) return { ok: true }

  // A concurrent first save may win the INSERT race. Retry only that user's UPDATE.
  if (insertError.code === '23505') {
    const { data: raced, error: retryError } = await sb
      .from('member_profiles')
      .update(profileFields)
      .eq('user_id', user.id)
      .select('user_id')
      .maybeSingle()
    if (!retryError && raced) return { ok: true }
    return { ok: false, error: explain(retryError ?? insertError) }
  }
  return { ok: false, error: explain(insertError) }
}

export async function finishOnboarding(): Promise<Result> {
  const { sb, user } = await session()
  if (!user) return { ok: false, error: 'Please sign in again.' }
  // onboarded_at is server-managed and intentionally not writable through table grants.
  // This RPC derives the target row exclusively from auth.uid(); no client-supplied ID.
  const { error } = await sb.rpc('finish_member_onboarding')
  return error ? { ok: false, error: explain(error) } : { ok: true }
}

export async function toggleSave(id: string, on: boolean): Promise<Result> {
  const p = pid.safeParse(id)
  if (!p.success) return { ok: false, error: 'Invalid profile.' }
  const { sb, user } = await session()
  if (!user) redirect('/login?next=/booking')
  const { error } = on
    ? await sb.from('saved_profiles').upsert({ user_id: user.id, profile_id: p.data }, { onConflict: 'user_id,profile_id', ignoreDuplicates: true })
    : await sb.from('saved_profiles').delete().eq('user_id', user.id).eq('profile_id', p.data)
  return error ? { ok: false, error: explain(error) } : { ok: true }
}

export async function sendMessage(fd: FormData) {
  const p = z.object({ id: pid, body: z.string().trim().min(1).max(2000) }).safeParse(Object.fromEntries(fd))
  if (!p.success) return back('/booking', 'err', 'Write a message of up to 2,000 characters.')
  const here = `/booking/${p.data.id}`
  const { sb, user } = await session()
  if (!user) return back(`/login?next=${encodeURIComponent(here)}`, 'err', 'Sign in to send a message.')
  const { error } = await sb.from('profile_messages').insert({ user_id: user.id, profile_id: p.data.id, body: p.data.body })
  if (error) return back(here, 'err', explain(error))
  return back('/scheduled', 'ok', 'Message saved. Sample profiles are fictional, so no reply will arrive.')
}

export async function requestSession(fd: FormData) {
  const p = z.object({ id: pid, start: z.iso.datetime(), note: z.string().trim().max(500).optional() }).safeParse(Object.fromEntries(fd))
  if (!p.success) return back('/booking', 'err', 'Pick a valid date and time.')
  const here = `/booking/${p.data.id}`
  const { sb, user } = await session()
  if (!user) return back(`/login?next=${encodeURIComponent(here)}`, 'err', 'Sign in to schedule.')
  const { error } = await sb.from('schedule_requests').insert({ user_id: user.id, profile_id: p.data.id, starts_at: p.data.start, note: p.data.note || null })
  if (error) return back(here, 'err', explain(error))
  return back('/scheduled', 'ok', 'Session requested. It is saved to your schedule.')
}

export async function cancelSession(fd: FormData) {
  const p = z.object({ id: z.string().uuid() }).safeParse(Object.fromEntries(fd))
  if (!p.success) return back('/scheduled', 'err', 'Invalid request.')
  const { sb } = await session()
  const { data, error } = await sb.from('schedule_requests').update({ status: 'canceled' }).eq('id', p.data.id).select('id')
  if (error || !data?.length) return back('/scheduled', 'err', 'Could not cancel that request.')
  return back('/scheduled', 'ok', 'Request canceled.')
}
