import Link from 'next/link'
import { headers } from 'next/headers'
import { createClient } from '@/lib/server'
import AuthForms from '@/components/AuthForms'
import Flash from '@/components/Flash'
import { safeNext } from '@/lib/util'

export const metadata = { title: 'Sign in · slotwise.' }

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; mode?: string; oauth_error?: string; oauth_success?: string }> }) {
  const sp = await searchParams
  const nonce = (await headers()).get('x-nonce') ?? undefined
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const next = safeNext(sp.next, '/booking')
  const signup = sp.mode === 'signup'
  const q = (mode: string) => `/login?mode=${mode}&next=${encodeURIComponent(next)}`

  return (
    <div className="auth">
      <section className="auth-art">
        <div className="eyebrow">Welcome to slotwise.</div>
        <h1 className="display" style={{ fontSize: 'clamp(36px,4.4vw,58px)', margin: 0 }}>Book the right professional in minutes.</h1>
        <ul>
          <li>Search doctors, coaches and consultants</li>
          <li>Message, schedule and save profiles you like</li>
          <li>Mimi helps you write messages that sound professional</li>
        </ul>
      </section>

      <section className="auth-form">
        <div>
          <h2 style={{ margin: 0 }}>{user ? 'You are signed in' : signup ? 'Create your account' : 'Welcome back'}</h2>
          <p className="mute" style={{ margin: '6px 0 0' }}>{user ? `Authenticated as ${user.email ?? 'your Google account'}.` : signup ? 'It takes less than a minute.' : 'Sign in to continue.'}</p>
          {user ? (
            <p className="flash ok" role="status">Your Supabase session has been verified. You have returned to the sign-up page while remaining authenticated.</p>
          ) : (
            <>
              <div className="seg"><Link href={q('signin')} className={signup ? '' : 'on'}>Log in</Link><Link href={q('signup')} className={signup ? 'on' : ''}>Create account</Link></div>
              <Flash />
              {sp.oauth_error === 'google' && <p className="flash err" role="alert">Google sign-in could not be completed. Please try again or use email and password.</p>}
              <AuthForms
                signup={signup}
                next={next}
                googleNext={signup ? '/login?mode=signup&oauth_success=google' : next}
                nonce={nonce}
                siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? ''}
              />
            </>
          )}
          <p className="mute small" style={{ marginTop: 18 }}>By continuing you agree to our essential cookies. Analytics stay off unless you accept them.</p>
        </div>
      </section>
    </div>
  )
}
