import './globals.css'
import { DM_Sans } from 'next/font/google'
import { cookies, headers } from 'next/headers'
import Mimi from '@/components/Mimi'
import Nav from '@/components/Nav'
import Onboarding from '@/components/Onboarding'
import { CookieBanner } from '@/components/client'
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
  const hasRequiredName = typeof me?.full_name === 'string' && me.full_name.trim().length >= 2
  const onboarded = !!me?.onboarded_at && hasRequiredName

  return (
    <html lang="en">
      <body className={font.className}>
        <Nav signedIn={!!user} name={me?.full_name ?? user?.email ?? ''} />
        {children}
        <footer><div className="wrap">© slotwise. Sample profiles are fictional. Records are archived, never deleted.</div></footer>
        <Mimi signedIn={!!user} tips={!!user && onboarded} />
        {user && !onboarded && <Onboarding defaultName={me?.full_name ?? ''} />}
        <CookieBanner initial={consent} />
        {/* Third-party analytics exist in the page only after explicit consent, decided on the server. */}
        {consent === 'all' && process.env.ANALYTICS_SRC && <script nonce={nonce} defer src={process.env.ANALYTICS_SRC} />}
      </body>
    </html>
  )
}
