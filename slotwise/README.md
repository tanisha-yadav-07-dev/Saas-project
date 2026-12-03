# slotwise.: secure booking directory + store (Next.js 15 · Supabase · Stripe)

Security lives in the database first; the UI and server actions only shape requests.

| Layer | Where | What it enforces |
|---|---|---|
| Database | `supabase/migrations/0001_init.sql`, `0002_members.sql` | RLS on every table, 4 store roles, `EXCLUDE USING gist` double-booking guard, stock `CHECK`, role-escalation trigger, append-only audit log, plan limits and read-only mode, private per-user resume bucket (5 MB, documents only), per-user rate limits on messages and sessions |
| Server | `middleware.ts`, `src/app/*actions.ts`, `api/mimi`, `api/webhooks/stripe` | HttpOnly session cookies, zod validation, file-signature check for resumes, Stripe signature + idempotency, Mimi key kept server-side with an hourly per-user budget |
| Compliance | `components/client.tsx`, `layout.tsx`, `api/gdpr/export` | `cookie_consent` gates analytics server-side, one-click JSON export (profile, messages, sessions, saved, resume link) |

## Member experience
Sign in → popup: persona → name, working time, resume drag-and-drop → welcome → tips tour. Booking page has search + 4 category filters (7 fictional profiles each, 28 total), save, message, schedule. **Mimi** is a right-hand sidebar (button, `M` key, or Help) that polishes messages. Profiles are demo data: messages and session requests are stored for the signed-in user only.

## Run it
1. In the Supabase SQL editor run `0001_init.sql`, then `0002_members.sql`.
2. `cp .env.example .env.local` and fill it in. `ANTHROPIC_API_KEY` powers Mimi; without it the sidebar says Mimi is not configured.
3. `npm install && npm run dev`
4. Stripe webhook: `stripe listen --forward-to localhost:3000/api/webhooks/stripe` → `STRIPE_WEBHOOK_SECRET`. Events: `checkout.session.completed`, `checkout.session.expired`, `customer.subscription.created|updated|deleted`.
5. Supabase Auth → add `http://localhost:3000/auth/callback` to redirect URLs.

## Notes
- The service role key is server-only (webhook, one email lookup for team invites).
- Owners are created only by `create_organization`; nobody can grant or change owner through the API.
- Tips progress is stored in the browser (`localStorage`), not in the database.
