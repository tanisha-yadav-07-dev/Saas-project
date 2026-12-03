/** Display only: all stored amounts are integer cents. */
export const money = (cents: number, currency: string) =>
  new Intl.NumberFormat('en', { style: 'currency', currency }).format(cents / 100)

/** "12.50" -> 1250 without floating point. Returns null for anything that is not a plain amount. */
export function toCents(v: string) {
  const m = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(v.trim())
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : null
}

/** Only same-site relative paths survive: blocks open redirects. */
export const safeNext = (v: unknown, fallback = '/dashboard') =>
  typeof v === 'string' && /^\/(?!\/)[\w\-./?=&%]*$/.test(v) ? v : fallback

// Display copy only. The real limits are enforced by Postgres triggers (see 0001_init.sql).
export const PLANS = {
  starter: { label: 'Starter', limits: ['20 products', '50 bookings / month', 'Community support'] },
  pro: { label: 'Pro', limits: ['500 products', '1,000 bookings / month', 'Revenue analytics'] },
  enterprise: { label: 'Enterprise', limits: ['Unlimited products', 'Unlimited bookings', 'Priority support'] },
} as const
