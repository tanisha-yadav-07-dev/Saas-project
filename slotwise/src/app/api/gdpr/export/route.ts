import { createAdmin, createClient } from '@/lib/server'
import { hasFreshCaptchaVerification } from '@/lib/auth-security'
import { protectIncoming, protectSensitiveExport } from '@/lib/arcjet'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const denied = (status: number, retryAfter?: string) => new Response(
  status === 429 ? 'rate limit exceeded' : status === 503 ? 'security verification unavailable' : 'request denied',
  {
    status,
    headers: {
      'Cache-Control': 'no-store',
      ...(retryAfter ? { 'Retry-After': retryAfter } : {}),
    },
  },
)

export async function GET(request: Request) {
  // Do not rely on middleware alone: protect this high-sensitivity handler directly.
  const edgeProtection = await protectIncoming(request, 'app')
  if (!edgeProtection.allowed) return denied(edgeProtection.status, edgeProtection.retryAfter)

  const sb = await createClient()
  const { data: { user }, error: authError } = await sb.auth.getUser()
  if (authError || !user) return denied(401)
  if (!(await hasFreshCaptchaVerification(sb, user.id))) return denied(403)

  // Three exports per verified account per hour, independent of IP rotation.
  const exportLimit = await protectSensitiveExport(request, user.id)
  if (!exportLimit.allowed) return denied(exportLimit.status, exportLimit.retryAfter)

  // Service-role reads are explicitly scoped to the authenticated user's own rows.
  const admin = createAdmin()
  const [profile, orders, bookings, member, saved, messages, sessions] = await Promise.all([
    admin.from('profiles')
      .select('id,email,full_name,created_at,updated_at')
      .eq('id', user.id),
    admin.from('orders')
      .select('id,org_id,status,total_cents,currency,created_at,order_items(id,product_id,quantity,unit_cents)')
      .eq('user_id', user.id),
    admin.from('bookings')
      .select('id,org_id,resource_id,customer_name,start_time,end_time,amount_cents,status,created_at')
      .eq('user_id', user.id),
    admin.from('member_profiles')
      .select('user_id,persona,full_name,work_start,work_end,work_tz,resume_path,resume_name,onboarded_at,created_at,updated_at')
      .eq('user_id', user.id),
    admin.from('saved_profiles')
      .select('user_id,profile_id,created_at')
      .eq('user_id', user.id),
    admin.from('profile_messages')
      .select('id,profile_id,body,created_at')
      .eq('user_id', user.id),
    admin.from('schedule_requests')
      .select('id,profile_id,starts_at,note,status,created_at')
      .eq('user_id', user.id),
  ])
  if ([profile, orders, bookings, member, saved, messages, sessions].some((result) => result.error)) {
    return denied(500)
  }

  // A short-lived signed URL is generated only for the authenticated user's own resume.
  const resumePath = member.data?.[0]?.resume_path
  const resume = resumePath
    ? (await sb.storage.from('resumes').createSignedUrl(resumePath, 300)).data?.signedUrl ?? null
    : null

  const body = JSON.stringify({
    exported_at: new Date().toISOString(),
    account: { id: user.id, email: user.email },
    profile: profile.data,
    orders: orders.data,
    bookings: bookings.data,
    member_profile: member.data,
    resume_download_url_valid_5m: resume,
    saved_profiles: saved.data,
    messages: messages.data,
    schedule_requests: sessions.data,
  }, null, 2)

  return new Response(body, {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': 'attachment; filename="my-data.json"',
      'Cache-Control': 'no-store, private',
      'Pragma': 'no-cache',
      'Vary': 'Cookie, Authorization',
    },
  })
}
