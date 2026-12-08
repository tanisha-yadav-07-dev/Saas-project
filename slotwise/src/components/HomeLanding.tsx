'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type ReactNode } from 'react'

const PRACTICES = [
  'Northside Physio', 'Lumen Coaching', 'Fieldstone Clinic', 'Harbor Therapy',
  'Atlas Advisory', 'Cedar Clinic', 'Meridian Dental', 'Oakline Studio',
  'The Practice Room', 'Goodwell Coaching',
]

const PRACTICE_TYPES = [
  { icon: '✳', title: 'Clinics', text: 'Keep every clinician’s availability, appointments and client details organised in one shared workspace.', tone: 'lavender' },
  { icon: '◌', title: 'Coaches', text: 'Let clients choose a session, book a time and pay before the conversation begins.', tone: 'peach' },
  { icon: '⌁', title: 'Independent practices', text: 'Run your schedule, payments and client admin without stitching together separate tools.', tone: 'blue' },
]

const REVIEWS = [
  ['Dana Whitfield', 'Physiotherapist', 'Clients book and pay up front. No-shows have nearly disappeared.', '#ffd9a8'],
  ['Marcus Bell', 'Executive coach', 'Payouts took ten minutes to set up. I stopped chasing invoices.', '#ffc2d6'],
  ['Priya Raman', 'Clinic manager', 'Each of our five clinicians sees only their own calls. That was the deal-breaker.', '#d9ccff'],
  ['Tomás Ferrer', 'Therapist', 'A client data request used to take an afternoon. Now it takes two minutes.', '#c5e4ff'],
  ['Leah Okoye', 'Nutrition consultant', 'Three tools became one. My Mondays are quiet now.', '#c9f0d8'],
  ['Ben Archer', 'Tutor', 'SMS reminders cost pennies, and students actually turn up.', '#ffe9a6'],
  ['Hannah Cole', 'Business adviser', 'I send the meeting summary before the client has left the call.', '#ffc2d6'],
  ['Jun Park', 'Agency owner', 'We moved a team of twelve over in a single afternoon.', '#d9ccff'],
] as const

const FAQ = [
  ['How do clients pay?', 'Clients choose a time on your booking page and pay by card through Stripe Checkout. The booking is confirmed once the payment succeeds.'],
  ['What does Slotwise cost?', 'The Starter plan is free. Paid plans add higher limits and additional capabilities. Your current plan and available upgrades are shown in your dashboard.'],
  ['When do I get paid?', 'Payments are processed through your connected Stripe account. Stripe pays out to your bank on the payout schedule configured in your Stripe account.'],
  ['Can my team have separate calendars?', 'Yes. Team roles control access, and members can work with the sessions assigned to them.'],
  ['Can I manage products as well as appointments?', 'Yes. Slotwise is designed for storefronts that offer products, appointments or both.'],
  ['Can I cancel a paid plan?', 'You can manage your subscription from your account billing area.'],
] as const

function HeroWaves() {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current
    if (!el) return
    const ctx = el.getContext('2d')
    if (!ctx) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0
    let width = 0
    let height = 0
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const palette = [[255,205,110],[255,150,60],[255,95,70],[255,70,140],[225,85,215],[130,90,255],[70,110,255]]
    const resize = () => {
      const rect = el.getBoundingClientRect()
      width = rect.width
      height = rect.height
      el.width = Math.max(1, Math.round(width * dpr))
      el.height = Math.max(1, Math.round(height * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    const colorAt = (u: number) => {
      const p = u * (palette.length - 1)
      const i = Math.min(Math.floor(p), palette.length - 2)
      const f = p - i
      return palette[i].map((v, k) => Math.round(v + (palette[i + 1][k] - v) * f))
    }
    const draw = (ms: number) => {
      if (!el.isConnected) return
      ctx.clearRect(0, 0, width, height)
      const t = ms / 1000
      ctx.lineCap = 'round'
      for (let i = 0; i < 260; i++) {
        const u = i / 259
        const c = colorAt(u)
        const wave = Math.sin(t * .45 + u * 5)
        const sx = width * (.5 + .34 * u) + wave * width * .03
        const ex = width * (.74 + .34 * u) + Math.sin(t * .35 + u * 3 + 1) * width * .04
        ctx.lineWidth = width * (.014 + .012 * Math.sin(u * 9 + t * .3))
        ctx.beginPath()
        ctx.moveTo(sx, -30)
        ctx.bezierCurveTo(
          sx - width * .06 + Math.sin(t * .55 + u * 5) * width * .07, height * .28,
          ex - width * .34 + Math.cos(t * .4 + u * 4) * width * .09, height * .62 + Math.sin(t * .5 + u * 6) * height * .05,
          ex, height + 30,
        )
        ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},.2)`
        ctx.stroke()
      }
      if (!reduce) frame = requestAnimationFrame(draw)
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    if (reduce) draw(0)
    else frame = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [])
  return <canvas ref={canvas} className="home-waves" aria-hidden="true" />
}

function ReviewCard({ review }: { review: typeof REVIEWS[number] }) {
  const [name, role, quote, tint] = review
  const initials = name.split(' ').map((part) => part[0]).join('')
  return (
    <article className="home-review-card">
      <p>“{quote}”</p>
      <div className="home-review-person">
        <span style={{ background: tint }}>{initials}</span>
        <div><b>{name}</b><small>{role}</small></div>
      </div>
    </article>
  )
}

export default function HomeLanding({ plansSection }: { plansSection: ReactNode }) {
  const [showStoreRequired, setShowStoreRequired] = useState(false)
  return (
    <>
      <section className="home-hero">
        <HeroWaves />
        <div className="home-hero-copy">
          <p className="eyebrow">Scheduling · storefronts · payments</p>
          <h1>Scheduling infrastructure to grow your practice.</h1>
          <p className="home-hero-sub">Let clients book, pay and show up — from your first session to your thousandth. One calm place for your calendar, your payments and your client admin.</p>
          <div className="row home-hero-actions">
            <Link href="/dashboard" className="btn blue">Build your store</Link>
            <Link href="/stores" className="btn ghost">Explore stores</Link>
          </div>
          <p className="home-trust-note">For clinics, coaches and independent practices.</p>
        </div>
      </section>

      <section className="home-marquee" aria-label="Example practices">
        <div className="home-marquee-track">
          {[...PRACTICES, ...PRACTICES].map((name, i) => <span key={name + i}>{name}</span>)}
        </div>
      </section>

      <section className="home-section">
        <div className="home-section-heading">
          <p className="eyebrow">Made for your kind of work</p>
          <h2>One simple system. Different ways to practise.</h2>
          <p>Whether you run a clinic, coach clients one-to-one or manage an independent practice, keep the moving parts connected.</p>
        </div>
        <div className="home-practice-grid">
          {PRACTICE_TYPES.map((item) => (
            <article className={`home-practice-card ${item.tone}`} key={item.title}>
              <span className="home-practice-icon" aria-hidden="true">{item.icon}</span>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="home-section home-reviews">
        <div className="home-section-heading centered">
          <p className="eyebrow">The experience, at a glance</p>
          <h2>Loved by independent practices.</h2>
          <p>Illustrative sample reviews from the supplied design reference.</p>
        </div>
        <div className="home-review-rows">
          <div className="home-review-track">{[...REVIEWS.slice(0, 4), ...REVIEWS.slice(0, 4)].map((r, i) => <ReviewCard key={r[0] + i} review={r} />)}</div>
          <div className="home-review-track reverse">{[...REVIEWS.slice(4), ...REVIEWS.slice(4)].map((r, i) => <ReviewCard key={r[0] + i} review={r} />)}</div>
        </div>
      </section>

      <div onClickCapture={(event) => {
        const target = event.target
        if (target instanceof Element && target.closest('[data-requires-store="true"]')) {
          event.preventDefault()
          setShowStoreRequired(true)
        }
      }}>
        {plansSection}
      </div>

      {showStoreRequired && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setShowStoreRequired(false)
        }}>
          <section className="modal panel" role="dialog" aria-modal="true" aria-labelledby="store-required-title">
            <button type="button" className="modal-close" aria-label="Close" onClick={() => setShowStoreRequired(false)}>×</button>
            <p className="eyebrow">Plan upgrade</p>
            <h2 id="store-required-title">You need to own a store first to upgrade.</h2>
            <p>Create your store and become its owner before purchasing a paid plan.</p>
            <div className="row">
              <Link href="/dashboard" className="btn blue">Create your store</Link>
              <button type="button" className="btn ghost" onClick={() => setShowStoreRequired(false)}>Not now</button>
            </div>
          </section>
        </div>
      )}

      <section className="home-section home-faq">
        <div className="home-faq-intro">
          <p className="eyebrow">Good to know</p>
          <h2>Questions, answered.</h2>
          <p>Need a hand with something else? Visit your account or get in touch with your team.</p>
        </div>
        <div className="home-faq-list">
          {FAQ.map(([question, answer]) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </section>

    </>
  )
}
