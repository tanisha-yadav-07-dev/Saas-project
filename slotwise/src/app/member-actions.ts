'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { back, explain, session } from '@/lib/act'

type Result = { ok: true } | { ok: false; error: string }
const pid = z.string().regex(/^(doc|fit|coa|con)-[1-7]$/)
const profileName = z.string().trim().min(2).max(80)

export async function completeProfile(fd: FormData): Promise<Result> {
  const parsed = profileName.safeParse(fd.get('name'))
  if (!parsed.success) return { ok: false, error: 'Enter your full name (2–80 characters).' }

  const { sb, user } = await session()
  if (!user) return { ok: false, error: 'Please sign in again.' }

  // Only the authenticated user's own profile row can be changed; user_id is never updated.
  const profileFields = { full_name: parsed.data }
  const { data: updated, error: updateError } = await sb
    .from('member_profiles')
    .update(profileFields)
    .eq('user_id', user.id)
    .select('user_id')
    .maybeSingle()

  if (updateError) return { ok: false, error: explain(updateError) }
  if (updated) return { ok: true }

  // RLS must enforce user_id = auth.uid() for this first-time insert.
  const { error: insertError } = await sb
    .from('member_profiles')
    .insert({ user_id: user.id, ...profileFields })

  if (!insertError) return { ok: true }

  // Handle only a unique-key race, and retry against the same authenticated user.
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

  // Enforce the required full name server-side; do not trust the client step state.
  const { data: profile, error: profileError } = await sb
    .from('member_profiles')
    .select('full_name')
    .eq('user_id', user.id)
    .maybeSingle()

  if (profileError) return { ok: false, error: explain(profileError) }
  if (typeof profile?.full_name !== 'string' || profile.full_name.trim().length < 2) {
    return { ok: false, error: 'Enter your full name before completing onboarding.' }
  }

  // The RPC derives ownership exclusively from auth.uid(); no client-supplied ID.
  const { error } = await sb.rpc('finish_member_onboarding')
  return error ? { ok: false, error: explain(error) } : { ok: true }
}

export async function getSavedProfiles(): Promise<string[]> {
  const { sb, user } = await session()
  if (!user) return []
  const { data, error } = await sb
    .from('saved_profiles')
    .select('profile_id')
    .eq('user_id', user.id)
  if (error) throw new Error('Saved profiles could not be refreshed.')
  return (data ?? []).map((row) => row.profile_id)
}

export async function toggleSave(id: string, on: boolean): Promise<Result> {
  const p = pid.safeParse(id)
  if (!p.success) return { ok: false, error: 'Invalid profile.' }
  const { sb, user } = await session()
  if (!user) return { ok: false, error: 'Sign in to save profiles.' }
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
