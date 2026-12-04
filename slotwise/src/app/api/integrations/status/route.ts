import { NextRequest, NextResponse } from 'next/server'
import { protectAccountRequest } from '@/lib/arcjet'
import { readAccountIntegrationStatus } from '@/lib/integration-vault'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const revalidate = 0

const noStore = { 'Cache-Control': 'no-store, private', Vary: 'Cookie, Authorization' }
const denied = (status: number) => NextResponse.json(
  { status: 'not_authorized_for_account', integrations: {} },
  { status, headers: noStore },
)

export async function GET(request: NextRequest) {
  const accountId = request.nextUrl.searchParams.get('account')
  if (!accountId) return denied(403)

  const result = await readAccountIntegrationStatus(accountId)
  if (!result.ok) return denied(result.status)

  const rate = await protectAccountRequest(request, result.role + ':' + result.accountId)
  if (!rate.allowed) return denied(rate.status)

  return NextResponse.json({
    status: 'authorized',
    account: { id: result.accountId, role: result.role },
    integrations: result.integrations,
  }, { headers: noStore })
}
