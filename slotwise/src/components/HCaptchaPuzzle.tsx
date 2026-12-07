'use client'

import Script from 'next/script'
import { useEffect, useRef, useState } from 'react'

type HCaptchaOptions = {
  sitekey: string
  theme: 'light' | 'dark'
  callback: (token: string) => void
  'expired-callback': () => void
  'error-callback': () => void
}

declare global {
  interface Window {
    hcaptcha?: {
      render: (container: HTMLElement, options: HCaptchaOptions) => string
      reset: (widgetId?: string) => void
    }
  }
}

/**
 * Public widget only. Its token is untrusted until completeGoogleSignIn
 * verifies it against hCaptcha Siteverify using the server-only secret.
 */
export default function HCaptchaPuzzle({
  siteKey,
  nonce,
  onToken,
}: {
  siteKey: string
  nonce?: string
  onToken: (token: string) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const widgetId = useRef<string | null>(null)
  const [scriptReady, setScriptReady] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!siteKey || !scriptReady || !container.current || !window.hcaptcha || widgetId.current) return

    let active = true
    try {
      widgetId.current = window.hcaptcha.render(container.current, {
        sitekey: siteKey,
        theme: 'light',
        callback: (token) => {
          if (!active) return
          setError(null)
          onToken(token)
        },
        'expired-callback': () => {
          if (!active) return
          onToken('')
          setError('The challenge expired. Please solve it again.')
        },
        'error-callback': () => {
          if (!active) return
          onToken('')
          setError('The visual security challenge could not be completed. Please retry.')
        },
      })
    } catch {
      onToken('')
      setError('The visual security challenge could not be initialized. Reload and try again.')
    }

    return () => {
      active = false
      if (widgetId.current && window.hcaptcha) {
        try {
          window.hcaptcha.reset(widgetId.current)
        } catch {
          // The widget is being unmounted; no token is retained or reused.
        }
      }
      widgetId.current = null
    }
  }, [siteKey, scriptReady, onToken])

  if (!siteKey) {
    return <p className="flash err" role="alert">Visual CAPTCHA is not configured. Google sign-in is temporarily unavailable.</p>
  }

  return (
    <div className="stack" style={{ margin: '12px 0' }}>
      <Script
        src="https://js.hcaptcha.com/1/api.js?render=explicit"
        strategy="afterInteractive"
        nonce={nonce}
        onReady={() => setScriptReady(true)}
        onError={() => {
          onToken('')
          setError('Could not load the visual security challenge. Check your connection and reload.')
        }}
      />
      <div ref={container} aria-label="hCaptcha visual security challenge" />
      {error && <p className="flash err" role="alert">{error}</p>}
    </div>
  )
}
