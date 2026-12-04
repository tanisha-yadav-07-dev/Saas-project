import { handleGroqChat } from '@/lib/groq-chat'

export const runtime = 'nodejs'

// Backwards-compatible endpoint for older Mimi clients; requests use Groq too.
export async function POST(req: Request) {
  return handleGroqChat(req)
}
