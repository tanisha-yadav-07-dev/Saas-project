'use client'

import Script from 'next/script'
import { useEffect, useRef, useState } from 'react'

type TurnstileOptions = {
  sitekey: string
  action: string
  theme: 'auto'
  callback: (token: string) => void
  'expired-callback': () => void
  'error-callback': () => void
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

  useEffect(() => {
    if (!siteKey || !scriptReady || !container.current || !window.turnstile || widgetId.current) return

    widgetId.current = window.turnstile.render(container.current, {
      sitekey: siteKey,
      action: 'auth',
      theme: 'auto',
      callback: onToken,
      'expired-callback': () => onToken(''),
      'error-callback': () => onToken(''),
    })

    return () => {
      if (widgetId.current) {
        window.turnstile?.remove(widgetId.current)
        widgetId.current = null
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
      />
      <div ref={container} aria-label="Security verification" />
    </div>
  )
}
