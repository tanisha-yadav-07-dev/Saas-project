'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { completeGoogleSignIn } from '@/app/actions'
import TurnstileCaptcha from '@/components/TurnstileCaptcha'

export default function GoogleOAuthVerification({
  flow,
  next,
  nonce,
  siteKey,
}: {
  flow: string
  next: string
  nonce?: string
  siteKey: string
}) {
  const [captchaToken, setCaptchaToken] = useState('')
  const formRef = useRef<HTMLFormElement>(null)
  const submitted = useRef(false)
  const onToken = useCallback((token: string) => setCaptchaToken(token), [])

  useEffect(() => {
    if (!captchaToken || submitted.current) return
    submitted.current = true
    formRef.current?.requestSubmit()
  }, [captchaToken])

  return (
    <form ref={formRef} action={completeGoogleSignIn} className="stack">
      <input type="hidden" name="flow" value={flow} />
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="captchaToken" value={captchaToken} />
      <TurnstileCaptcha siteKey={siteKey} nonce={nonce} onToken={onToken} />
      <p className="mute small" role="status" aria-live="polite">
        {captchaToken
          ? 'Verification passed. Completing your sign-in…'
          : 'Complete the security check. Your account will be signed in automatically after verification.'}
      </p>
    </form>
  )
}
