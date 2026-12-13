'use client'

import { useCallback, useState, type CSSProperties, type ReactNode, type FormEvent } from 'react'
import { useFormStatus } from 'react-dom'
import { googleSignIn, signIn, signUp } from '@/app/actions'
import TurnstileCaptcha from '@/components/TurnstileCaptcha'

function PendingSubmitButton({
  children,
  className,
  style,
  disabled = false,
}: {
  children: ReactNode
  className: string
  style?: CSSProperties
  disabled?: boolean
}) {
  const { pending } = useFormStatus()
  return (
    <button type="submit" className={className} style={style} disabled={disabled || pending}>
      {pending ? 'Please wait…' : children}
    </button>
  )
}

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
  const [showPassword, setShowPassword] = useState(false)
  const [passwordWarning, setPasswordWarning] = useState(false)
  const onToken = useCallback((token: string) => setCaptchaToken(token), [])
  const authBlocked = !siteKey || !captchaToken

  return (
    <div className="stack">
      <section aria-label="Security verification" className="stack" style={{ gap: 6 }}>
        <p className="mute small" role="status" aria-live="polite">
          {captchaToken
            ? 'Security check complete. Choose how to continue.'
            : 'Complete this one-time security check to enable sign-in.'}
        </p>
        <TurnstileCaptcha siteKey={siteKey} nonce={nonce} onToken={onToken} />
      </section>

      <form action={googleSignIn} className="stack">
        <input type="hidden" name="next" value={googleNext} />
        <input type="hidden" name="captchaToken" value={captchaToken} />
        <PendingSubmitButton className="btn" style={{ width: '100%', marginBottom: 4 }} disabled={authBlocked}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.9 6.1-15Z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.8l-6.6-5.1c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3A20 20 0 0 0 24 44Z"/><path fill="#FBBC05" d="M12.6 27.7a12 12 0 0 1 0-7.4V15H5.8a20 20 0 0 0 0 18Z"/><path fill="#EA4335" d="M24 12.1c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 6.1 29.5 4 24 4A20 20 0 0 0 5.8 15l6.8 5.3c1.6-4.8 6.1-8.2 11.4-8.2Z"/></svg>
          Continue with Google
        </PendingSubmitButton>
      </form>

      <div className="mute small" style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '4px 0' }}><span style={{ height: 1, background: 'var(--line)', flex: 1 }} /><span>or continue with email</span><span style={{ height: 1, background: 'var(--line)', flex: 1 }} /></div>

      <form
        action={signup ? signUp : signIn}
        className="stack"
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          if (!signup) return
          const form = event.currentTarget
          const password = String(new FormData(form).get('password') ?? '')
          const specialCharacters = "!@#$%^&*()_+-=[]{};':\"\\|<>?,./`~"
          const valid =
            password.length >= 10 &&
            password.length <= 72 &&
            /[a-z]/.test(password) &&
            /[A-Z]/.test(password) &&
            /[0-9]/.test(password) &&
            [...specialCharacters].some((character) => password.includes(character))
          if (!valid) {
            event.preventDefault()
            setPasswordWarning(true)
            form.querySelector<HTMLInputElement>('input[name="password"]')?.focus()
          } else {
            setPasswordWarning(false)
          }
        }}
      >
        <input type="hidden" name="next" value={next} />
        <input type="hidden" name="captchaToken" value={captchaToken} />
        <label className="field">Email<input name="email" type="email" placeholder="you@example.com" autoComplete="email" autoFocus required /></label>
        <label className="field">Password
          <span className="password-control">
            <input name="password" type={showPassword ? 'text' : 'password'} placeholder={signup ? '10+ chars, upper/lower, number, symbol' : 'Your password'} minLength={signup ? 10 : 1} maxLength={72} onChange={() => setPasswordWarning(false)} autoComplete={signup ? 'new-password' : 'current-password'} required />
            <button
              type="button"
              className="password-visibility"
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              title={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? (
                <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.8 10.8 0 0 1 12 5c5.2 0 8.7 4.6 9.5 6-.3.6-1.2 1.9-2.7 3.2M6.2 6.2C3.9 7.7 2.7 9.7 2.5 11c.8 1.4 4.3 6 9.5 6 1 0 2-.2 2.9-.5" /></svg>
              ) : (
                <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z" /><circle cx="12" cy="12" r="2.5" /></svg>
              )}
            </button>
          </span>
        </label>
        {signup && (
          <p className="mute small" style={{ marginTop: -8, fontSize: 12, lineHeight: 1.5 }}>
            Password must contain 10–72 characters, at least one uppercase letter, one lowercase letter, one number, and one special character (such as ! @ # $ % &amp; *).
          </p>
        )}
        {signup && passwordWarning && (
          <div className="flash err" role="alert" aria-live="assertive">
            <strong>Password must contain all the required character types.</strong>
            <span>Please include:</span>
            <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>
              <li>At least one lowercase letter (a–z)</li>
              <li>At least one uppercase letter (A–Z)</li>
              <li>At least one number (0–9)</li>
              <li>At least one supported symbol, such as ! @ # $ % &amp; *</li>
            </ul>
          </div>
        )}
        <PendingSubmitButton className="btn blue" style={{ marginTop: 6 }} disabled={authBlocked}>{signup ? 'Create account' : 'Log in'}</PendingSubmitButton>
      </form>
    </div>
  )
}
