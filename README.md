# Slotwise — Security-First Multi-Tenant SaaS

**A full-stack booking and storefront platform with PostgreSQL-enforced tenant boundaries and layered request protection.**

<img width="1415" height="762" alt="image" src="https://github.com/user-attachments/assets/9c18ccd9-77c8-427d-b4ce-176498fa0856" />

Slotwise is a multi-tenant SaaS application for storefronts, services, bookings, subscriptions, and member profiles. Security controls are implemented across the database, server actions, authentication flow, and request-protection layer.

## Security Architecture

### Arcjet — Edge Request & Abuse Protection

Arcjet is a first-class part of Slotwise's server-side security layer, configured in `slotwise/src/lib/arcjet.ts`.

- **Shield (LIVE):** applied to protected request profiles to block suspicious request patterns.
- **Bot detection (LIVE):** authentication, billing, chat, OAuth, and export profiles use `detectBot({ allow: [] })`, denying detected bots.
- **Operation-specific rate limits:** keyed by the configured client IP characteristic (`ip.src`).
  - Authentication: 10 requests per minute.
  - Billing: 5 requests per minute.
  - Chat: 20 requests per minute.
  - OAuth: 10 requests per minute.
  - Data export: 3 requests per hour.
- **Fail-closed protection:** protected requests are rejected when Arcjet is not configured or its protection decision errors. They are not silently allowed through.
- **Webhook profile:** uses Shield; provider signature verification and event idempotency are handled separately by the Stripe webhook endpoint.

These controls are layered protections, not a guarantee that every route or every attack is covered. They do not replace authentication, authorization, database policies, or application validation.

### PostgreSQL Row-Level Security & Tenant Roles

Tenant data access is enforced with PostgreSQL Row-Level Security (RLS), role checks, grants, and database constraints—not just frontend visibility.

Organization membership uses these actual database roles:

- `owner`
- `admin`
- `staff`
- `customer`

Policies scope organization records to the caller's membership and permitted role. The database also protects owner membership and prevents ordinary users from assigning themselves the owner role.

Member-side tables—including `member_profiles`, `saved_profiles`, `profile_messages`, `schedule_requests`, and `mimi_usage`—use `auth.uid()` ownership policies. Resume storage is private and its storage policies scope objects to the authenticated user's folder.

### Server-Side Validation & Authentication

- Server actions validate user-supplied fields with Zod before database operations.
- Supabase sessions are verified server-side; client-side state is not treated as authorization.
- Cloudflare Turnstile is used in the authentication flow, with server-side Siteverify for the Google OAuth verification path and Supabase CAPTCHA validation for email/password authentication.
- Privileged service-role writes are kept in server-side code and used only for operations that require them.

### Stripe Webhook Signature Verification & Event Idempotency

The Stripe webhook endpoint verifies the Stripe signature against the **raw request body** before processing an event. It records Stripe event IDs in a table with a primary key, so duplicate deliveries are not processed twice. Privileged database writes occur only after signature verification. If event processing fails, the event record is removed so Stripe can retry.

### Database-Enforced Booking & Inventory Integrity

- A PostgreSQL GiST exclusion constraint prevents overlapping non-canceled bookings for the same resource, including concurrent booking attempts.
- Inventory reservation runs in a database function: stock is decremented conditionally, product prices are read from the database, and product rows are processed in a stable order.
- Database constraints validate quantities, prices, stock, membership keys, and other critical fields.
- Audit records are append-only through database triggers and privileges for the covered entities.

### HTTP Policy & Session Cookies

The middleware sets a nonce-based Content Security Policy and a Referrer Policy. It does **not** claim a fully strict CSP: the current policy permits inline styles. Supabase session cookies written through the middleware are set with `HttpOnly`, `SameSite=Lax`, and `Secure` in production.

## Application Capabilities

- Multi-tenant organizations and role-scoped store management.
- Storefront products, inventory, and order checkout.
- Service listings and appointment booking.
- Member profiles, saved professionals, messages, and schedule requests.
- Private resume uploads with a 5 MB limit and document MIME-type restrictions.
- Stripe subscriptions and verified webhook processing.
- Mimi assistant endpoint with server-side provider configuration and usage controls.

## Technology Stack

| Layer | Technology |
|---|---|
| Application | Next.js 15, React 19, TypeScript |
| Database & authentication | Supabase, PostgreSQL, Supabase Auth |
| Validation | Zod |
| Request protection | Arcjet |
| Authentication challenge | Cloudflare Turnstile |
| Payments | Stripe |
| Hosting | Vercel |

## Repository Structure

```text
saas-project/
└── slotwise/
    ├── src/
    │   ├── app/             # Routes, server actions and API endpoints
    │   ├── components/      # UI components
    │   └── lib/             # Server clients and security helpers
    └── supabase/
        └── migrations/      # Database schema, RLS and integrity controls
```

## Run Locally

1. Create a Supabase project.
2. Apply the SQL migrations in `slotwise/supabase/migrations/` in order.
3. Configure the environment variables described in `slotwise/.env.example`. Keep secrets server-side and never commit real credentials.
4. Install dependencies and start the application:

```bash
cd slotwise
npm install
npm run dev
```

5. Configure the Supabase Auth redirect URLs and the required Stripe test-mode webhook settings for local testing.

See [the Slotwise application README](slotwise/README.md) for application-specific setup details.

## Security Engineering Principle

> In cybersecurity, the goal is to make the attack more expensive than the reward.

Slotwise uses layered controls: Arcjet helps filter and rate-limit hostile traffic, server-side code validates and authorizes operations, and PostgreSQL enforces data ownership and critical integrity constraints.
