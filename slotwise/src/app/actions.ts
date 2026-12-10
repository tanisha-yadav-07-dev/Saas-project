'use server'

import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { back, explain, session } from '@/lib/act'
import { createAdmin, createClient, getStripe } from '@/lib/server'
import { MOCK_STORES } from '@/lib/mock-stores'
import { safeNext, toCents } from '@/lib/util'
import { protectServerAction } from '@/lib/arcjet'

const SITE = () => {
  const configured = process.env.SITE_URL
  if (!configured) {
    if (process.env.NODE_ENV !== 'production') return 'http://localhost:3000'
    throw new Error('SITE_URL is required in production.')
  }

  const parsed = new URL(configured)
  const localDevelopment = process.env.NODE_ENV !== 'production' &&
    ['localhost', '127.0.0.1'].includes(parsed.hostname)

  if (
    (parsed.protocol !== 'https:' && !(localDevelopment && parsed.protocol === 'http:')) ||
    parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash
  ) {
    throw new Error('SITE_URL must be a trusted origin.')
  }

  return parsed.origin
}
const uuid = z.string().uuid()

const PRODUCTION_APP_HOSTS = new Set([
  'my-saas-project-tanisha-full-stack.vercel.app',
  'my-saas-project-tanisha-full-stack-web-bba3.vercel.app',
  'my-saas-project-tanisha-full-stack-git-main-web-bba3.vercel.app',
])

/**
 * Keep the OAuth callback on the exact same approved host that initiated
 * PKCE, so the browser's verifier cookie remains available. Never trust an
 * arbitrary forwarded-host header or reflect an unvalidated Host value.
 */
async function authOrigin(): Promise<string | null> {
  if (process.env.NODE_ENV !== 'production') return SITE()

  const host = (await headers()).get('host')?.toLowerCase()
  if (!host || !PRODUCTION_APP_HOSTS.has(host)) return null
  return `https://${host}`
}

const slugOf = (fd: FormData) => {
  const s = String(fd.get('slug') ?? '')
  return /^[a-z0-9-]{3,40}$/.test(s) ? s : ''
}
const dash = (fd: FormData) => `/dashboard?org=${slugOf(fd)}`

async function hasRole(sb: Awaited<ReturnType<typeof createClient>>, org: string, ...roles: string[]) {
  const { data } = await sb.rpc('org_role_of', { p_org: org })
  return roles.includes(data)
}

/** An RLS-filtered UPDATE that touches 0 rows is a permission failure, not a success. */
async function changed(q: PromiseLike<{ data: unknown[] | null; error: { code?: string; message: string } | null }>, fd: FormData, okMsg: string) {
  const { data, error } = await q
  if (error) return back(dash(fd), 'err', explain(error))
  if (!data?.length) return back(dash(fd), 'err', 'You do not have permission for that.')
  return back(dash(fd), 'ok', okMsg)
}

// ───────────── auth ─────────────
const email = z.string().trim().toLowerCase().email().max(254)
const captchaTokenSchema = z.string().min(1).max(2048)

async function verifyTurnstile(token: string): Promise<boolean> {
  // A single provider is used throughout: email auth forwards this token to
  // Supabase Auth; Google OAuth verifies the same token here before PKCE exchange.
  const secret = process.env.TURNSTILE_SECRET_KEY
  if (!secret || token.length > 2048) return false

  try {
    const expectedHost = new URL(SITE()).hostname
    // Exact production aliases owned by this Vercel project. Never trust
    // arbitrary Host or forwarded-host headers for Siteverify authorization.
    const allowedHosts = new Set([
      expectedHost,
      'my-saas-project-tanisha-full-stack-web-bba3.vercel.app',
      'my-saas-project-tanisha-full-stack-git-main-web-bba3.vercel.app',
    ])
    if (process.env.NODE_ENV !== 'production') {
      allowedHosts.add('localhost')
      allowedHosts.add('127.0.0.1')
    }

    const body = new URLSearchParams({ secret, response: token })
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) return false

    const result: unknown = await response.json()
    if (!result || typeof result !== 'object') return false

    const verified = result as { success?: unknown; hostname?: unknown; action?: unknown }
    return verified.success === true &&
      typeof verified.hostname === 'string' &&
      allowedHosts.has(verified.hostname) &&
      verified.action === 'auth'
  } catch {
    // Fail closed: a provider timeout or malformed response must not bypass verification.
    return false
  }
}

export async function googleSignIn(fd: FormData) {
  if ((await protectServerAction('auth')) !== 'allowed') {
    return back('/login', 'err', 'Authentication is temporarily unavailable or this request was blocked. Please try again later.')
  }
  const next = safeNext(fd.get('next'), '/booking')

  const callbackOrigin = await authOrigin()
  if (!callbackOrigin) return back('/login', 'err', 'This website address is not approved for Google sign-in.')
  const sb = await createClient()
  const { data, error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${callbackOrigin}/auth/callback?next=${encodeURIComponent(next)}` },
  })
  if (error || !data.url) return back(`/login?next=${encodeURIComponent(next)}`, 'err', 'Google sign-in is unavailable right now. Please try again.')
  redirect(data.url)
}

/**
 * The OAuth callback deliberately does not create a session. It stores the
 * one-time Supabase PKCE code in a short-lived HttpOnly cookie and sends the
 * browser to a Turnstile interstitial. Only this action exchanges the code,
 * after Cloudflare Siteverify succeeds on the server.
 */
export async function completeGoogleSignIn(fd: FormData) {
  const parsed = z.object({
    flow: uuid,
    next: z.string().max(2048).optional(),
    captchaToken: captchaTokenSchema,
  }).safeParse(Object.fromEntries(fd))

  if (!parsed.success) return back('/login?oauth_error=google', 'err', 'Google sign-in could not be verified. Please try again.')

  const { flow, captchaToken, next: rawNext } = parsed.data
  const next = safeNext(rawNext, '/booking')
  const cookieName = `slotwise_google_oauth_${flow}`
  const cookieStore = await cookies()
  const code = cookieStore.get(cookieName)?.value

  if (!code || code.length > 2048) {
    cookieStore.delete(cookieName)
    return back('/login?oauth_error=google', 'err', 'Your Google sign-in expired. Please start again.')
  }

  if ((await protectServerAction('auth')) !== 'allowed') {
    return back(`/auth/verify?flow=${flow}&next=${encodeURIComponent(next)}`, 'err', 'Authentication is temporarily unavailable or this request was blocked. Please retry.')
  }

  if (!(await verifyTurnstile(captchaToken))) {
    return back(`/auth/verify?flow=${flow}&next=${encodeURIComponent(next)}`, 'err', 'Security verification failed. Complete the check again.')
  }

  // Consume the short-lived code cookie before exchanging it. Supabase also
  // enforces the PKCE verifier and one-time authorization-code semantics.
  cookieStore.delete(cookieName)
  const supabase = await createClient()
  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)
  if (exchangeError) return back('/login?oauth_error=google', 'err', 'Google sign-in could not be completed. Please try again.')

  // Confirm the server can validate the newly established Supabase session
  // before reporting success or redirecting the browser.
  const { data: { user }, error: userError } = await supabase.auth.getUser()
  if (userError || !user) return back('/login?oauth_error=google', 'err', 'Google sign-in could not be confirmed. Please start again.')
  redirect(next)
}

export async function signIn(fd: FormData) {
  if ((await protectServerAction('auth')) !== 'allowed') {
    return back('/login', 'err', 'Authentication is temporarily unavailable or this request was blocked. Please try again later.')
  }
  const next = safeNext(fd.get('next'), '/booking')
  const here = `/login?next=${encodeURIComponent(next)}`
  const p = z.object({ email, password: z.string().min(1).max(72), captchaToken: captchaTokenSchema }).safeParse(Object.fromEntries(fd))
  if (!p.success) return back(here, 'err', 'Complete the security check and enter your email and password.')
  const sb = await createClient()
  const { error } = await sb.auth.signInWithPassword({
    email: p.data.email,
    password: p.data.password,
    options: { captchaToken: p.data.captchaToken },
  })
  if (error) return back(here, 'err', 'Invalid email or password.')
  redirect(next)
}

export async function signUp(fd: FormData) {
  if ((await protectServerAction('auth')) !== 'allowed') {
    return back('/login', 'err', 'Authentication is temporarily unavailable or this request was blocked. Please try again later.')
  }
  const next = safeNext(fd.get('next'), '/booking')
  const here = `/login?next=${encodeURIComponent(next)}`
  const p = z.object({ email, password: z.string().min(10).max(72), captchaToken: captchaTokenSchema }).safeParse(Object.fromEntries(fd))
  if (!p.success) return back(here, 'err', 'Complete the security check and use a valid email and password of at least 10 characters.')
  const sb = await createClient()
  const { data, error } = await sb.auth.signUp({
    email: p.data.email,
    password: p.data.password,
    options: {
      emailRedirectTo: `${SITE()}/auth/callback?next=${encodeURIComponent(next)}`,
      captchaToken: p.data.captchaToken,
    },
  })
  if (error) return back(here, 'err', 'Could not create that account.')
  if (data.session) redirect(next)
  return back(here, 'ok', 'Check your inbox to confirm your email.')
}

export async function signOut() {
  const sb = await createClient()
  await sb.auth.signOut()
  redirect('/')
}

// ───────────── storefront ─────────────
export async function buyMockProduct(fd: FormData) {
  const slug = String(fd.get('slug') ?? '')
  const productId = String(fd.get('product') ?? '')
  const store = MOCK_STORES.find((item) => item.slug === slug)
  const product = store?.products.find((item) => item.id === productId)
  const here = store ? `/store/${store.slug}` : '/stores'
  if (!store || !product) return back('/stores', 'err', 'That sample product is unavailable.')

  const { user } = await session()
  if (!user) return back(`/login?next=${encodeURIComponent(here)}`, 'err', 'Sign in to buy a demo product.')

  // Demo storefronts are deliberately locked to the Slotwise platform's Stripe TEST account.
  // Never create a sample-store Checkout Session using a live-mode secret.
  if (process.env.STRIPE_MOCK_CHECKOUT_ENABLED !== 'true' ||
      !process.env.STRIPE_SECRET_KEY?.startsWith('sk_test_') ||
      !process.env.STRIPE_WEBHOOK_SECRET?.startsWith('whsec_') ||
      !process.env.SITE_URL) {
    return back(here, 'err', 'Demo checkout is not configured. Add the Slotwise Stripe test key and enable mock checkout.')
  }

  try {
    const checkout = await getStripe().checkout.sessions.create({
      mode: 'payment',
      customer_email: user.email,
      client_reference_id: `mock:${store.slug}:${product.id}`,
      metadata: {
        checkout_type: 'slotwise_mock_store',
        mock_store_slug: store.slug,
        mock_product_id: product.id,
        buyer_user_id: user.id,
      },
      line_items: [{
        quantity: 1,
        price_data: {
          currency: store.currency.toLowerCase(),
          unit_amount: product.amount,
          product_data: { name: `${store.name} — ${product.name}`, description: product.description },
        },
      }],
      success_url: `${SITE()}${here}?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${SITE()}${here}?checkout=cancelled`,
    })
    if (!checkout.url) return back(here, 'err', 'Stripe did not return a checkout link.')
    redirect(checkout.url)
  } catch (error) {
    // Next.js redirect() throws a control-flow error; allow that redirect to reach the framework.
    if (error && typeof error === 'object' && 'digest' in error && String((error as { digest?: string }).digest).startsWith('NEXT_REDIRECT')) throw error
    return back(here, 'err', 'Stripe test checkout could not be started. Check the test key and account currency settings.')
  }
}

export async function buy(fd: FormData) {
  const here = `/store/${slugOf(fd)}`
  const p = z.object({ org_id: uuid, product: uuid, qty: z.coerce.number().int().min(1).max(20) }).safeParse(Object.fromEntries(fd))
  if (!p.success) return back(here, 'err', 'Invalid request.')
  if (!process.env.STRIPE_SECRET_KEY?.startsWith('sk_test_') ||
      !process.env.STRIPE_WEBHOOK_SECRET?.startsWith('whsec_') ||
      !process.env.SITE_URL) {
    return back(here, 'err', 'Test checkout is not configured. Please try again later.')
  }
  const { sb, user } = await session()
  if (!user) return back(`/login?next=${encodeURIComponent(here)}`, 'err', 'Sign in to check out.')

  // Stock is reserved and the price is read inside one DB transaction.
  const { data: orderId, error } = await sb.rpc('check_and_reserve_inventory', {
    p_org: p.data.org_id, p_items: [{ product_id: p.data.product, qty: p.data.qty }],
  })
  if (error) return back(here, 'err', explain(error))

  let url: string | null = null
  try {
    const { data: order } = await sb.from('orders').select('currency, order_items(quantity, unit_cents, products(name))').eq('id', orderId).single()
    const s = await getStripe().checkout.sessions.create({
      mode: 'payment',
      client_reference_id: orderId,
      metadata: { order_id: orderId },
      customer_email: user.email,
      expires_at: Math.floor(Date.now() / 1000) + 1800,
      line_items: order!.order_items.map((i: any) => ({
        quantity: i.quantity,
        price_data: { currency: order!.currency.toLowerCase(), unit_amount: i.unit_cents, product_data: { name: i.products?.name ?? 'Item' } },
      })),
      success_url: `${SITE()}${here}`,
      cancel_url: `${SITE()}${here}`,
    })
    await createAdmin().from('orders').update({ stripe_session_id: s.id }).eq('id', orderId)
    url = s.url
  } catch {
    await createAdmin().rpc('cancel_pending_order', { p_order: orderId }) // give the stock back
  }
  if (!url) return back(here, 'err', 'Checkout is unavailable right now.')
  redirect(url)
}

export async function bookSlot(fd: FormData) {
  const here = `/store/${slugOf(fd)}`
  const p = z.object({ resource: uuid, start: z.iso.datetime() }).safeParse(Object.fromEntries(fd))
  if (!p.success) return back(here, 'err', 'Pick a valid time.')
  const { sb, user } = await session()
  if (!user) return back(`/login?next=${encodeURIComponent(here)}`, 'err', 'Sign in to book.')
  const { error } = await sb.rpc('book_slot', { p_resource: p.data.resource, p_start: p.data.start })
  if (error) return back(here, 'err', explain(error))
  return back(here, 'ok', 'Request sent. The store will confirm it shortly.')
}

// ───────────── dashboard (RLS is the real gatekeeper; these only shape requests) ─────────────
const storeProfileInput = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().min(10).max(500),
  keywords: z.string().trim().min(2).max(240),
  category: z.enum(['doctor', 'coach', 'consultant']),
  currency: z.enum(['USD', 'EUR', 'GBP', 'INR']),
})

function parseStoreKeywords(value: string) {
  return [...new Set(value.split(',').map((tag) => tag.trim().toLowerCase()).filter(Boolean))]
    .filter((tag) => /^[a-z0-9][a-z0-9 -]{0,31}$/.test(tag))
    .slice(0, 8)
}

export async function createStore(fd: FormData) {
  const shopifyShop = String(fd.get('shopify_shop') ?? '').trim().toLowerCase()
  const p = storeProfileInput.safeParse(Object.fromEntries(fd))
  if (!p.success) return back('/dashboard', 'err', 'Enter a store name, a description (10–500 characters), valid keywords and a category.')
  if (shopifyShop && !/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shopifyShop)) {
    return back('/dashboard', 'err', 'Enter a valid Shopify myshopify.com store domain, or leave it blank.')
  }
  const keywords = parseStoreKeywords(p.data.keywords)
  if (!keywords.length || keywords.length !== p.data.keywords.split(',').filter((tag) => tag.trim()).length) {
    return back('/dashboard', 'err', 'Add 1–8 valid keywords separated by commas.')
  }

  const { user } = await session()
  if (!user) return back('/login?next=%2Fdashboard', 'err', 'Sign in to create a store.')
  // The RPC returns both identifiers from the same transaction, avoiding a
  // second sequential Supabase request after creation.
  const { data: createdRows, error } = await createAdmin().rpc('create_organization_profile', {
    p_actor: user.id,
    p_name: p.data.name,
    p_description: p.data.description,
    p_keywords: keywords,
    p_category: p.data.category,
    p_currency: p.data.currency,
  })
  const created = Array.isArray(createdRows) ? createdRows[0] : null
  if (
    error ||
    !created ||
    typeof created.organization_id !== 'string' ||
    !uuid.safeParse(created.organization_id).success ||
    typeof created.store_slug !== 'string' ||
    !/^[a-z0-9-]{3,40}$/.test(created.store_slug)
  ) {
    return back('/dashboard', 'err', error ? explain(error) : 'The store could not be created.')
  }
  if (shopifyShop) {
    // Bind OAuth to the ID returned by the creation transaction. The connect
    // route independently re-checks the authenticated owner/admin membership.
    const connect = new URLSearchParams({ org: created.organization_id, shop: shopifyShop })
    redirect(`/api/integrations/shopify/connect?${connect.toString()}`)
  }
  redirect(`/my-stores/${encodeURIComponent(created.store_slug)}`)
}

export async function updateStoreProfile(fd: FormData) {
  const p = z.object({
    org_id: uuid,
    name: z.string().trim().min(2).max(80),
    description: z.string().trim().min(10).max(500),
    keywords: z.string().trim().min(2).max(240),
    category: z.enum(['doctor', 'coach', 'consultant']),
  }).safeParse(Object.fromEntries(fd))
  if (!p.success) return back('/my-stores', 'err', 'Check the store name, description, keywords and category.')
  const keywords = parseStoreKeywords(p.data.keywords)
  if (!keywords.length || keywords.length !== p.data.keywords.split(',').filter((tag) => tag.trim()).length) {
    return back('/my-stores', 'err', 'Add 1–8 valid keywords separated by commas.')
  }
  const { sb, user } = await session()
  if (!user) return back('/login?next=%2Fmy-stores', 'err', 'Sign in to edit this store.')
  const { data, error } = await createAdmin().rpc('update_organization_profile', {
    p_actor: user.id,
    p_org: p.data.org_id,
    p_name: p.data.name,
    p_description: p.data.description,
    p_keywords: keywords,
    p_category: p.data.category,
  })
  if (error || data !== true) return back('/my-stores', 'err', error ? explain(error) : 'You do not have permission to edit this store.')
  const { data: org } = await sb.from('organizations').select('slug').eq('id', p.data.org_id).single()
  if (!org?.slug) return back('/my-stores', 'err', 'Store details were saved, but the store page could not be opened.')
  redirect(`/my-stores/${encodeURIComponent(org.slug)}?saved=1`)
}

const item = z.object({
  org_id: uuid,
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional(),
  price: z.string(),
  stock: z.coerce.number().int().min(0).max(1_000_000).default(0),
  minutes: z.coerce.number().int().min(15).max(480).default(60),
})

async function addItem(fd: FormData, table: 'products' | 'resources') {
  const p = item.safeParse(Object.fromEntries(fd))
  const cents = p.success ? toCents(p.data.price) : null
  if (!p.success || cents === null) return back(dash(fd), 'err', 'Check the name and price (e.g. 12.50).')
  const { sb } = await session()
  const row = { org_id: p.data.org_id, name: p.data.name, description: p.data.description || null, amount_cents: cents }
  const { error } = await sb.from(table).insert(table === 'products' ? { ...row, stock_count: p.data.stock } : { ...row, slot_minutes: p.data.minutes })
  if (error) return back(dash(fd), 'err', explain(error))
  return back(dash(fd), 'ok', 'Published.')
}
export async function addProduct(fd: FormData) {
  return addItem(fd, 'products')
}
export async function addResource(fd: FormData) {
  return addItem(fd, 'resources')
}

export async function archive(fd: FormData) {
  const p = z.object({ table: z.enum(['products', 'resources']), id: uuid }).safeParse(Object.fromEntries(fd))
  if (!p.success) return back(dash(fd), 'err', 'Invalid request.')
  const { sb } = await session()
  return changed(sb.from(p.data.table).update({ is_archived: true, is_active: false }).eq('id', p.data.id).select('id'), fd, 'Archived. Records are never hard-deleted.')
}

export async function setBooking(fd: FormData) {
  const p = z.object({ id: uuid, status: z.enum(['confirmed', 'canceled']) }).safeParse(Object.fromEntries(fd))
  if (!p.success) return back(dash(fd), 'err', 'Invalid request.')
  const { sb } = await session()
  return changed(sb.from('bookings').update({ status: p.data.status }).eq('id', p.data.id).select('id'), fd, `Booking ${p.data.status}.`)
}

export async function assignBooking(fd: FormData) {
  const p = z.object({ id: uuid, staff: z.union([uuid, z.literal('')]) }).safeParse(Object.fromEntries(fd))
  if (!p.success) return back(dash(fd), 'err', 'Invalid request.')
  const { sb } = await session()
  return changed(sb.from('bookings').update({ assigned_to: p.data.staff || null }).eq('id', p.data.id).select('id'), fd, 'Assignment saved.')
}

export async function setOrder(fd: FormData) {
  const p = z.object({ id: uuid, op: z.enum(['fulfill', 'refund']) }).safeParse(Object.fromEntries(fd))
  if (!p.success) return back(dash(fd), 'err', 'Invalid request.')
  const { sb } = await session()
  const { data: o } = await sb.from('orders').select('org_id, stripe_payment_intent, status').eq('id', p.data.id).maybeSingle()
  // Order status is finance-critical: only a verified owner/admin server action or Stripe webhook may change it.
  if (!o || !(await hasRole(sb, o.org_id, 'owner', 'admin'))) return back(dash(fd), 'err', 'You do not have permission for that.')

  if (p.data.op === 'fulfill') {
    if (o.status !== 'paid') return back(dash(fd), 'err', 'Only paid orders can be fulfilled.')
    return changed(
      createAdmin().from('orders').update({ status: 'fulfilled' }).eq('id', p.data.id).eq('status', 'paid').select('id'),
      fd,
      'Marked fulfilled.',
    )
  }

  if (!o.stripe_payment_intent || !['paid', 'fulfilled'].includes(o.status)) return back(dash(fd), 'err', 'Only paid orders can be refunded.')
  try {
    await getStripe().refunds.create({ payment_intent: o.stripe_payment_intent }, { idempotencyKey: `refund-${p.data.id}` })
  } catch {
    return back(dash(fd), 'err', 'Stripe could not process the refund.')
  }
  return changed(
    createAdmin().from('orders').update({ status: 'refunded' }).eq('id', p.data.id).in('status', ['paid', 'fulfilled']).select('id'),
    fd,
    'Refunded.',
  )
}

export async function setMember(fd: FormData) {
  const p = z.object({ org_id: uuid, email, role: z.enum(['admin', 'staff', 'customer', 'remove']) }).safeParse(Object.fromEntries(fd))
  if (!p.success) return back(dash(fd), 'err', 'Enter a valid email and role.')
  const { sb } = await session()
  if (!(await hasRole(sb, p.data.org_id, 'owner'))) return back(dash(fd), 'err', 'Only owners manage the team.')
  const { data: target } = await createAdmin().from('profiles').select('id').eq('email', p.data.email).maybeSingle()
  if (!target) return back(dash(fd), 'err', 'That person needs to sign up first.')
  const q = p.data.role === 'remove'
    ? sb.from('org_members').delete().eq('org_id', p.data.org_id).eq('user_id', target.id).select('user_id')
    : sb.from('org_members').upsert({ org_id: p.data.org_id, user_id: target.id, role: p.data.role }, { onConflict: 'org_id,user_id' }).select('user_id')
  return changed(q, fd, 'Team updated.')
}

export async function upgrade(fd: FormData) {
  const p = z.object({ org_id: uuid, plan: z.enum(['pro', 'enterprise']) }).safeParse(Object.fromEntries(fd))
  if (!p.success) return back(dash(fd), 'err', 'Invalid request.')
  const { sb, user } = await session()
  if (!user || !(await hasRole(sb, p.data.org_id, 'owner'))) return back(dash(fd), 'err', 'Only owners manage billing.')
  const price = p.data.plan === 'pro' ? process.env.STRIPE_PRICE_ID_PRO : process.env.STRIPE_PRICE_ID_BUSINESS
  // Keep every billing path in Stripe Test Mode until explicitly reviewed for live launch.
  if (!price || !/^price_[A-Za-z0-9]+$/.test(price) ||
      !process.env.STRIPE_SECRET_KEY?.startsWith('sk_test_') ||
      !process.env.STRIPE_WEBHOOK_SECRET?.startsWith('whsec_') ||
      !process.env.SITE_URL) {
    return back(dash(fd), 'err', 'Test billing is not fully configured yet. Please try again later.')
  }

  let checkoutUrl: string | null = null
  try {
    const { data: sub } = await sb.from('subscriptions').select('stripe_customer_id').eq('org_id', p.data.org_id).maybeSingle()
    const checkout = await getStripe().checkout.sessions.create({
      mode: 'subscription',
      line_items: [{ price, quantity: 1 }],
      customer: sub?.stripe_customer_id ?? undefined,
      customer_email: sub?.stripe_customer_id ? undefined : user.email,
      subscription_data: { metadata: { org_id: p.data.org_id } }, // the webhook finds the store through this
      success_url: `${SITE()}${dash(fd)}`,
      cancel_url: `${SITE()}${dash(fd)}`,
    })
    checkoutUrl = checkout.url
  } catch {
    return back(dash(fd), 'err', 'Secure checkout could not be started. Please try again later.')
  }
  if (!checkoutUrl) return back(dash(fd), 'err', 'Secure checkout could not be started. Please try again later.')
  redirect(checkoutUrl)
}
