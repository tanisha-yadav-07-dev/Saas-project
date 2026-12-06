import { createClient } from '@/lib/server'
import { protectApiRequest } from '@/lib/arcjet'

export async function GET(request: Request) {
  const rejection = await protectApiRequest(request, 'export')
  if (rejection) return rejection
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return new Response('unauthorized', { status: 401 })

  // Explicit user filters: store owners can also read other customers' rows through RLS, so never rely on RLS alone here.
  const [profile, orders, bookings, member, saved, messages, sessions] = await Promise.all([
    sb.from('profiles').select('*').eq('id', user.id),
    sb.from('orders').select('*, order_items(*)').eq('user_id', user.id),
    sb.from('bookings').select('*').eq('user_id', user.id),
    sb.from('member_profiles').select('*').eq('user_id', user.id),
    sb.from('saved_profiles').select('*').eq('user_id', user.id),
    sb.from('profile_messages').select('*').eq('user_id', user.id),
    sb.from('schedule_requests').select('*').eq('user_id', user.id),
  ])
  if ([profile, orders, bookings, member, saved, messages, sessions].some((r) => r.error)) return new Response('export failed', { status: 500 })
  const resume = member.data?.[0]?.resume_path
    ? (await sb.storage.from('resumes').createSignedUrl(member.data[0].resume_path, 3600)).data?.signedUrl ?? null
    : null

  const body = JSON.stringify({
    exported_at: new Date().toISOString(),
    account: { id: user.id, email: user.email },
    profile: profile.data, orders: orders.data, bookings: bookings.data,
    member_profile: member.data, resume_download_url_valid_1h: resume,
    saved_profiles: saved.data, messages: messages.data, schedule_requests: sessions.data,
  }, null, 2)
  return new Response(body, {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': 'attachment; filename="my-data.json"',
      'Cache-Control': 'no-store',
    },
  })
}
