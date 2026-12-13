# Slotwise — Security-First Multi-Tenant SaaS Platform

**A full-stack booking and storefront platform engineered around tenant isolation, server-side authorization, and database-enforced integrity.**

<img width="1415" height="762" alt="image" src="https://github.com/user-attachments/assets/9c18ccd9-77c8-427d-b4ce-176498fa0856" />

Slotwise combines appointment scheduling, multi-tenant store management, subscriptions, and member experiences in a Next.js application. Its security model places critical data boundaries and business invariants in PostgreSQL, with server-side validation and authorization at the application layer.

## Security Architecture

### Strict Tenant Isolation — PostgreSQL Row-Level Security (RLS)

Tenant boundaries are enforced at the database layer, not merely by hiding records in the interface. Organization membership and role-aware policies scope access to tenant-owned records. Member-side data policies bind profile, saved-profile, message, schedule, and usage records to the authenticated user.

### Zero-Trust Request Handling

Client input is treated as untrusted. Server actions validate payloads with Zod, resolve the authenticated Supabase user on the server, and check organization-scoped permissions before privileged operations. Client-side state is never an authorization boundary.

### Cryptographic Webhook Verification & Idempotency

Stripe webhook events are verified against the signature of the **raw request body** before privileged database writes occur. A unique event ledger prevents the same Stripe event from being processed more than once; failed processing releases the event record so Stripe can retry.

### Granular Organization-Scoped RBAC

Authorization is evaluated against membership in the target organization. The database defines four scoped roles:

- `owner`
- `admin`
- `staff`
- `customer`

Database triggers protect owner assignment and membership changes against privilege escalation. A user's role in one organization is not a global administrative identity.

### Defense-in-Depth Bot & Abuse Mitigation

Arcjet Shield, bot detection, and operation-specific rate limits protect sensitive authentication, billing, chat, OAuth, and export paths. Cloudflare Turnstile is verified server-side for authentication flows. Protected operations fail closed when the protection service is unavailable.

### Hardened HTTP Security Controls

The application applies a nonce-based Content Security Policy, restrictive directives for scripts, frames and object embedding, a Referrer Policy, and secure cookie attributes including `HttpOnly`, `SameSite=Lax`, and `Secure` in production. Security policy is enforced by middleware rather than relying on client components.

### Idempotent Mutations & Concurrency Integrity

Critical invariants are enforced atomically by PostgreSQL:

- A GiST exclusion constraint prevents overlapping active bookings for the same resource—even when concurrent requests race.
- Inventory reservation updates stock conditionally and derives prices from database records, not client-submitted totals.
- Unique constraints and Stripe event IDs protect against duplicate records and repeated webhook processing.
- Database checks and triggers enforce quantity, stock, plan, and membership constraints.

## Application Capabilities

- Multi-tenant organizations with scoped membership and store roles.
- Service catalogs, appointment booking, and double-booking prevention.
- Store products, inventory reservation, orders, and Stripe checkout/webhooks.
- Subscription state and plan-limit enforcement.
- Member profiles, saved professionals, messages, and schedule requests.
- Private per-user resume storage with file-type and size restrictions.
- Mimi assistant endpoint with server-side provider credentials and usage controls.
- Cookie-consent-gated analytics and member data export.

## Technology Stack

| Layer | Technology |
|---|---|
| Application | Next.js 15, React 19, TypeScript |
| Database & identity | Supabase, PostgreSQL, Supabase Auth |
| Data security | PostgreSQL RLS, constraints, triggers, scoped roles |
| Validation | Zod |
| Abuse protection | Arcjet, Cloudflare Turnstile |
| Payments | Stripe |
| Deployment | Vercel |

## Repository Structure

```text
saas-project/
└── slotwise/
    ├── src/
    │   ├── app/             # Routes, server actions and API endpoints
    │   ├── components/      # UI components
    │   └── lib/             # Server clients, validation and security helpers
    └── supabase/
        └── migrations/      # Database schema, RLS and integrity controls
```

## Run Locally

1. Create a Supabase project.
2. Run the migrations in `slotwise/supabase/migrations/` in order.
3. Copy `slotwise/.env.example` to `slotwise/.env.local` and configure the required credentials. Keep secret values server-side; never commit real credentials.
4. Install dependencies and start the application:

```bash
cd slotwise
npm install
npm run dev
```

5. Configure the Supabase Auth redirect URL for your local origin and configure Stripe's test-mode webhook endpoint when testing payment flows.

For the detailed environment-variable list, setup notes, and member experience, see [the Slotwise application README](slotwise/README.md).

## Engineering Principle

> In cybersecurity, the goal is to make the attack more expensive than the reward.

Security controls are layered: the UI improves usability, server-side code validates and authorizes requests, and the database remains the final enforcement boundary for data access and critical invariants.
