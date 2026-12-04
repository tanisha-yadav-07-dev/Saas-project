import { handleGroqChat } from '@/lib/groq-chat'

export const runtime = 'nodejs'

export async function POST(req: Request) {
  return handleGroqChat(req)
}
