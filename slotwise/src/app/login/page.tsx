import Link from 'next/link'
import Flash from '@/components/Flash'
import { safeNext } from '@/lib/util'
import { signIn, signUp } from '../actions'

export const metadata = { title: 'Sign in · slotwise.' }

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; mode?: string }> }) {
  const sp = await searchParams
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
          <h2 style={{ margin: 0 }}>{signup ? 'Create your account' : 'Welcome back'}</h2>
          <p className="mute" style={{ margin: '6px 0 0' }}>{signup ? 'It takes less than a minute.' : 'Sign in to continue.'}</p>
          <div className="seg"><Link href={q('signin')} className={signup ? '' : 'on'}>Log in</Link><Link href={q('signup')} className={signup ? 'on' : ''}>Create account</Link></div>
          <Flash />
          <form action={signup ? signUp : signIn} className="stack">
            <input type="hidden" name="next" value={next} />
            <label className="field">Email<input name="email" type="email" placeholder="you@example.com" autoComplete="email" autoFocus required /></label>
            <label className="field">Password
              <input name="password" type="password" placeholder={signup ? 'At least 10 characters' : 'Your password'} minLength={signup ? 10 : 1} autoComplete={signup ? 'new-password' : 'current-password'} required />
            </label>
            <button className="btn blue" style={{ marginTop: 6 }}>{signup ? 'Create account' : 'Log in'}</button>
          </form>
          <p className="mute small" style={{ marginTop: 18 }}>By continuing you agree to our essential cookies. Analytics stay off unless you accept them.</p>
        </div>
      </section>
    </div>
  )
}
