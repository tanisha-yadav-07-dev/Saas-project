'use client'

import Script from 'next/script'
import { useEffect, useRef, useState } from 'react'

type TurnstileOptions = {
  sitekey: string
  action: string
  theme: 'auto'
  appearance: 'always'
  execution: 'render'
  retry: 'auto'
  'refresh-expired': 'auto'
  'refresh-timeout': 'auto'
  callback: (token: string) => void
  'expired-callback': () => void
  'error-callback': (errorCode: string) => void
}

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, options: TurnstileOptions) => string
      remove: (widgetId: string) => void
    }
  }
}

export default function TurnstileCaptcha({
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
    if (!siteKey || !scriptReady || !container.current || !window.turnstile || widgetId.current) return

    let active = true

    try {
      widgetId.current = window.turnstile.render(container.current, {
        sitekey: siteKey,
        action: 'auth',
        theme: 'auto',
        // Keep the managed widget visible. Cloudflare decides whether an
        // interactive checkbox challenge is needed from its risk signals.
        appearance: 'always',
        execution: 'render',
        retry: 'auto',
        'refresh-expired': 'auto',
        'refresh-timeout': 'auto',
        callback: (token) => {
          if (!active) return
          setError(null)
          onToken(token)
        },
        'expired-callback': () => {
          if (!active) return
          // Turnstile is configured to refresh expired tokens automatically.
          // Invalidate the old token immediately, but do not leave a stale
          // expiration error visible while the managed widget refreshes.
          onToken('')
          setError(null)
        },
        'error-callback': (errorCode) => {
          if (!active) return
          onToken('')
          const safeCode = String(errorCode).slice(0, 16)
          setError(
            safeCode === '110200'
              ? 'This website hostname is not authorized for security verification. Please contact support.'
              : `Security verification could not complete (code: ${safeCode}). Please retry.`,
          )
        },
      })
    } catch {
      onToken('')
      setError('Security verification could not be initialized. Please reload and try again.')
    }

    return () => {
      active = false
      if (widgetId.current) {
        try {
          window.turnstile?.remove(widgetId.current)
        } finally {
          widgetId.current = null
        }
      }
    }
  }, [siteKey, scriptReady, onToken])

  if (!siteKey) {
    return <p className="flash err" role="alert">Security verification is not configured. Sign-in is temporarily unavailable.</p>
  }

  return (
    <div className="stack" style={{ margin: '12px 0' }}>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        nonce={nonce}
        onReady={() => setScriptReady(true)}
        onError={() => {
          onToken('')
          setError('Could not load Cloudflare security verification. Check your connection and reload.')
        }}
      />
      <div ref={container} aria-label="Security verification" />
      {error && <p className="flash err" role="alert">{error}</p>}
    </div>
  )
}
