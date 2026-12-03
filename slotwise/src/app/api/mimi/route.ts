import { z } from 'zod'
import { createClient } from '@/lib/server'

export const runtime = 'nodejs'

const input = z.object({
  mode: z.enum(['polish', 'chat']),
  messages: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().trim().min(1).max(2000) })).min(1).max(8),
}).refine((b) => b.messages[0].role === 'user')

const BASE = `You are Mimi, the friendly writing assistant inside slotwise, a directory where people find doctors, fitness coaches, coaches and consultants.
You help people write clear, polite, professional messages and explain how slotwise works: browse and filter the directory, open a profile, save profiles, send a message, request a session time. The profiles are fictional demos.
Never invent facts, names, dates or symptoms. Do not give medical, legal or financial advice; suggest asking the professional instead. Keep answers short.`
const POLISH = `${BASE}
Task: rewrite the user's draft as a warm, concise, professional message that keeps their meaning. Reply with only the rewritten message, no preface and no quotes.`

export async function POST(req: Request) {
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return Response.json({ error: 'Sign in to use Mimi.' }, { status: 401 })

  const parsed = input.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return Response.json({ error: 'Invalid request.' }, { status: 400 })
  const key = process.env.ANTHROPIC_API_KEY
  if (!key) return Response.json({ error: 'Mimi is not configured yet.' }, { status: 503 })

  // Per-user budget: 20 calls per hour, counted in the database.
  const since = new Date(Date.now() - 3600_000).toISOString()
  const { count } = await sb.from('mimi_usage').select('id', { count: 'exact', head: true }).eq('user_id', user.id).gt('created_at', since)
  if ((count ?? 0) >= 20) return Response.json({ error: 'You have reached the hourly limit for Mimi. Try again soon.' }, { status: 429 })
  await sb.from('mimi_usage').insert({ user_id: user.id })

  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: process.env.MIMI_MODEL ?? 'claude-haiku-5-5',
      max_tokens: 600,
      system: parsed.data.mode === 'polish' ? POLISH : BASE,
      messages: parsed.data.messages,
    }),
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null)

  const data = r?.ok ? await r.json().catch(() => null) : null
  const reply = data?.content?.find((c: { type: string }) => c.type === 'text')?.text?.trim()
  return reply ? Response.json({ reply }) : Response.json({ error: 'Mimi could not answer right now.' }, { status: 502 })
}
