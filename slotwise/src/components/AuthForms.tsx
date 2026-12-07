'use client'

import { useCallback, useState } from 'react'
import { googleSignIn, signIn, signUp } from '@/app/actions'
import TurnstileCaptcha from '@/components/TurnstileCaptcha'

export default function AuthForms({
  signup,
  next,
  googleNext,
  nonce,
  siteKey,
}: {
  signup: boolean
  next: string
  googleNext: string
  nonce?: string
  siteKey: string
}) {
  const [captchaToken, setCaptchaToken] = useState('')
  const onToken = useCallback((token: string) => setCaptchaToken(token), [])
  const emailBlocked = !siteKey || !captchaToken

  return (
    <>
      <form action={googleSignIn} className="stack">
        <input type="hidden" name="next" value={googleNext} />
        <button type="submit" className="btn" style={{ width: '100%', marginBottom: 4 }} disabled={!siteKey}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.9 6.1-15Z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.8l-6.6-5.1c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3A20 20 0 0 0 24 44Z"/><path fill="#FBBC05" d="M12.6 27.7a12 12 0 0 1 0-7.4V15H5.8a20 20 0 0 0 0 18Z"/><path fill="#EA4335" d="M24 12.1c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 6.1 29.5 4 24 4A20 20 0 0 0 5.8 15l6.8 5.3c1.6-4.8 6.1-8.2 11.4-8.2Z"/></svg>
          Continue with Google
        </button>
      </form>
      <div className="mute small" style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '12px 0' }}><span style={{ height: 1, background: 'var(--line)', flex: 1 }} /><span>or continue with email</span><span style={{ height: 1, background: 'var(--line)', flex: 1 }} /></div>
      <TurnstileCaptcha siteKey={siteKey} nonce={nonce} onToken={onToken} />
      <form action={signup ? signUp : signIn} className="stack">
        <input type="hidden" name="next" value={next} />
        <input type="hidden" name="captchaToken" value={captchaToken} />
        <label className="field">Email<input name="email" type="email" placeholder="you@example.com" autoComplete="email" autoFocus required /></label>
        <label className="field">Password
          <input
            name="password"
            type="password"
            placeholder={signup ? 'Create a strong password' : 'Your password'}
            minLength={signup ? 10 : 1}
            maxLength={72}
            pattern={signup ? '(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[^A-Za-z0-9]).{10,72}' : undefined}
            title={signup ? 'Use 10–72 characters with at least one lowercase letter, one uppercase letter, one number and one special character.' : undefined}
            autoComplete={signup ? 'new-password' : 'current-password'}
            aria-describedby={signup ? 'signup-password-requirements' : undefined}
            required
          />
          {signup && (
            <span id="signup-password-requirements" className="mute small">
              At least 10 characters, including a lowercase letter, an uppercase letter, a number and a special character.
            </span>
          )}
        </label>
        <button className="btn blue" style={{ marginTop: 6 }} disabled={emailBlocked}>{signup ? 'Create account' : 'Log in'}</button>
      </form>
      {!captchaToken && siteKey && <p className="mute small" role="status">Complete the security check to continue.</p>}
    </>
  )
}
