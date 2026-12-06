import { handleGroqChat } from '@/lib/groq-chat'
import { protectApiRequest } from '@/lib/arcjet'

export const runtime = 'nodejs'

// Backwards-compatible endpoint for older Mimi clients; requests use Groq too.
export async function POST(req: Request) {
  const rejection = await protectApiRequest(req, 'chat')
  if (rejection) return rejection
  return handleGroqChat(req)
}
