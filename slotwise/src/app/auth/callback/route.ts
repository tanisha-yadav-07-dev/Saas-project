import { NextResponse } from 'next/server'
import { createClient } from '@/lib/server'
import { safeNext } from '@/lib/util'

export async function GET(req: Request) {
  const url = new URL(req.url)
  const code = url.searchParams.get('code')
  if (code) await (await createClient()).auth.exchangeCodeForSession(code)
  return NextResponse.redirect(new URL(safeNext(url.searchParams.get('next'), '/booking'), url.origin))
}
