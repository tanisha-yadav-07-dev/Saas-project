import { headers } from 'next/headers';
import { query } from './db';
import { env } from './env';

export type Availability = { tz: string; weekdays: number[]; startHour: number; endHour: number };
export type Pixel = { category: 'analytics' | 'marketing'; src: string };
export type Org = {
  id: string;
  slug: string;
  name: string;
  plan: 'free' | 'pro';
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  stripe_account_id: string | null;
  payouts_enabled: boolean;
  price_cents: number;
  availability: Availability;
  cookie_banner: { pixels: Pixel[] };
};

export const RESERVED_SLUGS = new Set(['www', 'app', 'api', 'admin', 'dashboard', 'static', 'mail']);

/** Tenant comes from the Host header only, never from the request body. */
export function orgSlugFromHost(host: string | null): string | null {
  const root = env('ROOT_DOMAIN').toLowerCase();
  const h = (host ?? '').toLowerCase();
  if (!h.endsWith(`.${root}`)) return null;
  const slug = h.slice(0, -(root.length + 1));
  return /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug) && !RESERVED_SLUGS.has(slug) ? slug : null;
}

export async function getOrg(slug: string): Promise<Org | undefined> {
  return (await query('SELECT * FROM organizations WHERE slug = $1', [slug])).rows[0];
}

export async function currentOrg(): Promise<Org | null> {
  const slug = orgSlugFromHost((await headers()).get('host'));
  return slug ? ((await getOrg(slug)) ?? null) : null;
}

export const orgUrl = (slug: string, path = '') =>
  `${process.env.NODE_ENV === 'production' ? 'https' : 'http'}://${slug}.${env('ROOT_DOMAIN')}${path}`;
