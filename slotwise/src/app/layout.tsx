import './globals.css'
import { DM_Sans } from 'next/font/google'
import { cookies, headers } from 'next/headers'
import Mimi from '@/components/Mimi'
import Nav from '@/components/Nav'
import Onboarding from '@/components/Onboarding'
import { CookieBanner } from '@/components/client'
import QueryProvider from '@/components/QueryProvider'
import { createClient } from '@/lib/server'

const font = DM_Sans({ subsets: ['latin'], display: 'swap' })

export const metadata = { title: 'slotwise.', description: 'Find the right professional and request a time that works for you.' }

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const requestHeaders = await headers()
  const nonce = requestHeaders.get('x-nonce') ?? undefined
  const raw = (await cookies()).get('cookie_consent')?.value
  const consent = raw === 'all' || raw === 'essential_only' ? raw : undefined

  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  const { data: me } = user
    ? await sb.from('member_profiles').select('full_name, onboarded_at').eq('user_id', user.id).maybeSingle()
    : { data: null }
  const profileName = typeof me?.full_name === 'string' ? me.full_name.trim() : ''
  const providerName = typeof user?.user_metadata?.full_name === 'string' ? user.user_metadata.full_name.trim() : ''
  const emailName = user?.email?.split('@')[0] ?? ''
  const displayName = profileName || providerName || emailName
  const hasRequiredName = profileName.length >= 2
  const onboarded = !!me?.onboarded_at && hasRequiredName

  return (
    <html lang="en">
      <body className={font.className}>
        <QueryProvider key={user?.id ?? 'anonymous'}>
          <Nav signedIn={!!user} name={displayName} userId={user?.id ?? ''} />
          {children}
          <footer><div className="wrap">© slotwise. Sample profiles are fictional. Records are archived, never deleted.</div></footer>
          <Mimi signedIn={!!user} tips={!!user && onboarded} />
          {user && !onboarded && <Onboarding defaultName={profileName} />}
          <CookieBanner initial={consent} />
          {/* Third-party analytics exist on the page only after explicit consent, decided on the server. */}
          {consent === 'all' && process.env.ANALYTICS_SRC && <script nonce={nonce} defer src={process.env.ANALYTICS_SRC} />}
        </QueryProvider>
      </body>
    </html>
  )
}
