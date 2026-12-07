import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import Flash from '@/components/Flash'
import GoogleOAuthVerification from '@/components/GoogleOAuthVerification'
import { safeNext } from '@/lib/util'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Verify sign-in · slotwise.' }

export default async function VerifyGoogleSignIn({
  searchParams,
}: {
  searchParams: Promise<{ flow?: string; next?: string }>
}) {
  const params = await searchParams
  const flow = typeof params.flow === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(params.flow)
    ? params.flow
    : ''
  const next = safeNext(params.next, '/booking')

  if (!flow) redirect('/login?oauth_error=google')

  const cookieName = `slotwise_google_oauth_${flow}`
  const code = (await cookies()).get(cookieName)?.value
  if (!code || code.length > 2048) redirect('/login?oauth_error=google')

  const nonce = (await headers()).get('x-nonce') ?? undefined
  return (
    <main className="auth">
      <section className="auth-form">
        <div>
          <h2 style={{ margin: 0 }}>One last security check</h2>
          <p className="mute" style={{ margin: '6px 0 18px' }}>
            Your Google account was selected. Complete the visual hCaptcha challenge to finish signing in.
          </p>
          <Flash />
          <GoogleOAuthVerification
            flow={flow}
            next={next}
            nonce={nonce}
            siteKey={process.env.NEXT_PUBLIC_HCAPTCHA_SITE_KEY ?? ''}
          />
        </div>
      </section>
    </main>
  )
}
