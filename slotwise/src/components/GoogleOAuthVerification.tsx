'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { completeGoogleSignIn } from '@/app/actions'
import HCaptchaPuzzle from '@/components/HCaptchaPuzzle'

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
  const [hcaptchaToken, setCaptchaToken] = useState('')
  const formRef = useRef<HTMLFormElement>(null)
  const submitted = useRef(false)
  const onToken = useCallback((token: string) => setCaptchaToken(token), [])

  useEffect(() => {
    if (!hcaptchaToken || submitted.current) return
    submitted.current = true
    formRef.current?.requestSubmit()
  }, [hcaptchaToken])

  return (
    <form ref={formRef} action={completeGoogleSignIn} className="stack">
      <input type="hidden" name="flow" value={flow} />
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="hcaptchaToken" value={hcaptchaToken} />
      <HCaptchaPuzzle siteKey={siteKey} nonce={nonce} onToken={onToken} />
      <p className="mute small" role="status" aria-live="polite">
        {hcaptchaToken
          ? 'Challenge passed. Completing your sign-in…'
          : 'Solve the visual challenge. Your account will be signed in automatically after verification.'}
      </p>
    </form>
  )
}
