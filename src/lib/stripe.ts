import 'server-only';
import Stripe from 'stripe';
import { env } from './env';

let client: Stripe | undefined;

/** Live charging is opt-in; a demo defaults to Stripe test mode only. */
export const stripe = () => {
  if (client) return client;
  const secret = env('STRIPE_SECRET_KEY');
  if (secret.startsWith('sk_live_') && process.env.ALLOW_LIVE_PAYMENTS !== 'true') {
    throw new Error('Live Stripe payments are disabled. Use an sk_test_ key for the demo.');
  }
  if (!secret.startsWith('sk_test_') && !secret.startsWith('sk_live_')) {
    throw new Error('Invalid Stripe secret key format');
  }
  client = new Stripe(secret);
  return client;
};

export const PLATFORM_FEE_PERCENT = 5;
