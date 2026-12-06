import { handleGroqChat } from '@/lib/groq-chat'
import { protectApiRequest } from '@/lib/arcjet'

export const runtime = 'nodejs'

export async function POST(req: Request) {
  const rejection = await protectApiRequest(req, 'chat')
  if (rejection) return rejection
  return handleGroqChat(req)
}
