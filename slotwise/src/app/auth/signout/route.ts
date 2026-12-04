import { NextResponse } from 'next/server'
import { createClient } from '@/lib/server'

export async function GET(request: Request) {
  const sb = await createClient()
  await sb.auth.signOut()
  return NextResponse.redirect(new URL('/login', request.url))
}
