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
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!siteKey || !scriptReady || widgetId.current) return

    const target = container.current
    const turnstile = window.turnstile

    // Do not silently leave an empty widget container when the script reports
    // ready but its public API is unavailable (for example, a blocked script).
    if (!target || !turnstile) {
      onToken('')
      setLoading(false)
      setError('Cloudflare security verification did not initialize. Check the browser connection and reload.')
      return
    }

    let active = true

    try {
      widgetId.current = turnstile.render(target, {
        sitekey: siteKey,
        action: 'auth',
        theme: 'auto',
        // Keep the managed widget visible. Invisible widget mode is controlled
        // in the Cloudflare dashboard and cannot be overridden by this option.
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
          onToken('')
          setError('Security verification expired. Please complete the check again.')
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
      setLoading(false)
    } catch {
      onToken('')
      setLoading(false)
      setError('Security verification could not be initialized. Please reload and try again.')
    }

    return () => {
      active = false
      if (widgetId.current) {
        try {
          turnstile.remove(widgetId.current)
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
          setLoading(false)
          setError('Could not load Cloudflare security verification. Check your connection and reload.')
        }}
      />
      <div ref={container} aria-label="Cloudflare security verification" />
      {loading && !error && <p className="mute small" role="status">Loading security verification…</p>}
      {error && <p className="flash err" role="alert">{error}</p>}
    </div>
  )
}
