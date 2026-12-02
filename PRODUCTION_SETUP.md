# Production integration setup

This branch adds xAI-powered assistance, Resend email, Twilio SMS, booking search, and the internal calendar.

## 1. Environment variables

Copy `.env.example` to `.env.local` for local development, or add the same variables to your hosting provider's encrypted environment-variable settings.

| Variable | Required | Purpose |
|---|---:|---|
| `DATABASE_URL` | Yes | Supabase PostgreSQL connection string for the restricted `app_user` database role |
| `ROOT_DOMAIN` | Yes | Root domain used for tenant subdomains (for local development: `localhost:3000`) |
| `SESSION_SECRET` | Yes | Random secret of at least 32 characters for signed session cookies and OAuth state |
| `RLS_CONTEXT_SECRET` | Yes | 32 random bytes in hex; same value is stored in the protected database secret table and server environment |
| `OWNER_EMAIL` | Yes | Exact verified Google email allowed to sign in and access the private demo |
| `ALLOW_LIVE_PAYMENTS` | No | Must remain `false` for a demo; live Stripe keys are blocked unless explicitly enabled |
| `GOOGLE_CLIENT_ID` | For Google sign-in | Google OAuth 2.0 client ID |
| `GOOGLE_CLIENT_SECRET` | For Google sign-in | Google OAuth 2.0 client secret |
| `GOOGLE_REDIRECT_URI` | For Google sign-in | Exact callback URL configured in Google Cloud Console |
| `STRIPE_SECRET_KEY` | Yes | Stripe secret key; use `sk_test_...` while testing |
| `STRIPE_WEBHOOK_SECRET` | Yes | Signing secret for the Stripe platform webhook |
| `STRIPE_CONNECT_WEBHOOK_SECRET` | Yes | Signing secret for the Stripe Connect webhook |
| `STRIPE_PRICE_PRO` | Yes for billing | Stripe Pro subscription price ID |
| `STRIPE_PRICE_SMS` | Yes for billing | Existing Stripe metered SMS price ID |
| `STRIPE_PRICE_AI` | Yes for billing | Existing Stripe metered AI price ID |
| `XAI_API_KEY` | For AI | xAI API key |
| `XAI_MODEL` | No | Model ID; defaults to `grok-4.7` |
| `RESEND_API_KEY` | For email | Resend API key |
| `EMAIL_FROM` | For email | Sender identity on a domain verified in Resend |
| `TWILIO_ACCOUNT_SID` | For SMS | Twilio Account SID |
| `TWILIO_AUTH_TOKEN` | For SMS | Twilio Auth Token |
| `TWILIO_PHONE_NUMBER` | For SMS | Twilio sender number in E.164 format |

Do not commit `.env.local`, API keys, database passwords, or webhook secrets. Never use a Supabase service-role key as the application's database credential. The application connects directly to PostgreSQL through `pg`; therefore `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are not used or required.

For Supabase, create/use a dedicated `app_user` role that does not own protected tables and does not have `BYPASSRLS` or superuser privileges. In the Supabase SQL Editor, run the following as the database owner (choose a strong password and keep it private):\n\n```sql\nCREATE ROLE app_user LOGIN PASSWORD 'REPLACE_WITH_A_STRONG_PASSWORD' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;\nGRANT CONNECT ON DATABASE postgres TO app_user;\nGRANT USAGE ON SCHEMA public TO app_user;\nALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;\n```\n\nThen run the base schema and migrations as the owner. Use the Supabase pooler connection string for `app_user` in `DATABASE_URL`; include `sslmode=require`. In the pooler URI, Supabase may require the username format `app_user.PROJECT_REF`. Keep the database owner credentials separate for migrations.

For this private demo, set `OWNER_EMAIL` to the exact Google account you control. Do not place the address in client code or commit it to Git. Public registration and password sign-in are disabled; only a verified Google sign-in matching this allowlist can create a session. The matching user and an `OWNER` membership must already exist in the database. Other Google accounts are rejected, even if they know a tenant URL.

Keep `ALLOW_LIVE_PAYMENTS=false` and use only Stripe test-mode keys for demonstrations. Application request limits are not provider billing caps; configure separate spend limits/alerts in xAI, Twilio, and Resend dashboards before entering their keys.

Generate both secrets separately:

```bash
openssl rand -base64 48
openssl rand -hex 32
```

After applying the security migration, insert the second value into the private database table using the Supabase SQL Editor as the database owner, then set that exact same value as `RLS_CONTEXT_SECRET` in the hosting provider:

```sql
INSERT INTO app_private.rls_context_secret (singleton, secret)
VALUES (true, 'PASTE_THE_64_CHARACTER_HEX_VALUE_HERE')
ON CONFLICT (singleton) DO UPDATE SET secret = EXCLUDED.secret;
```

Do not give `app_user` access to `app_private` or its secret table. The application signs every transaction's tenant/user/role context with this key; RLS rejects altered or unsigned context. The app intentionally fails closed until the matching key is configured.

Generate a session secret with:

```bash
openssl rand -base64 48
```

## 2. Database migration

Back up the database first. Run `db/migrations/20261201_production_integrations.sql` as the database/schema owner, not as `app_user`. It adds appointment duration and consent evidence, an exclusion constraint that blocks overlapping appointments, and the tenant-protected messages table.

The migration intentionally fails if existing bookings overlap under the new duration rules. Resolve those conflicts before rerunning it; it does not silently alter or delete existing appointments.

After that, run `db/migrations/20261202_security_hardening.sql` as the database owner. It revokes browser-role table access, forces RLS on the application tables, checks that `app_user` is not a superuser or `BYPASSRLS`, and creates the durable rate-limit table. Then run `db/migrations/20261203_professional_profiles.sql` as the database owner to add the profile, weekly availability and portfolio tables. Do not disable RLS to work around migration errors. For a fresh install, `db/schema.sql` includes the complete schema, hardening and professional-profile tables.

For a brand-new database, run `db/schema.sql` as the schema owner instead.

## 3. Provider setup

- **Google sign-in:** create a Web application OAuth client in Google Cloud Console. Add the exact `GOOGLE_REDIRECT_URI` as an authorized redirect URI and the root domain to authorized JavaScript origins. Google sign-in accepts only the verified email in `OWNER_EMAIL`; the matching user and `OWNER` membership must already exist. The OAuth state is signed and expires after 10 minutes. Password sign-in and public registration are disabled for this private demo.
- **xAI:** create an API key in the xAI Console and set `XAI_API_KEY`. The integration calls the xAI Responses API and defaults to `grok-4.7`. Prompts use `store: false`.
- **Resend:** verify your sending domain, create an API key, and set `EMAIL_FROM` to an address on that verified domain. Successful Stripe-paid bookings trigger a confirmation email; staff can also send email from the dashboard.
- **Twilio:** configure a permitted sender number and set the three Twilio variables. Phone numbers are validated in E.164 format. The application refuses to send SMS unless the booking stores explicit SMS consent and its timestamp/source.
- **Stripe:** keep test keys and test-mode webhook endpoints until end-to-end tests pass. Configure the existing webhook route `/api/stripe/webhook` for checkout completion/expiry, subscription changes, and connected-account updates. Store each endpoint's signing secret in the matching variable.

## 4. New application features

- Professional profile builder at `/t/profile`: display name, category, specialty, headline, biography, city, timezone, experience, displayed price, recurring weekly availability, portfolio upload and visibility control. Visible profiles appear in Schedule and have a shareable profile page. Portfolio uploads are stored in PostgreSQL (6 MB per file, up to 8 files); plan database storage and backups accordingly. The current `OWNER_EMAIL` private-demo restriction remains; this feature does not open registration to arbitrary Google accounts. Availability is displayed as a recurring schedule; real individual-provider booking/payment is not yet connected. Credentials are self-submitted and not verified.

- Public booking page: fetches available 30-minute slots from `/api/public/availability`.
- Internal calendar: `GET/POST /api/calendar` and `PATCH/DELETE /api/calendar/:id`.
- Booking search: `GET /api/search?q=...` with optional status/date/page filters.
- Client messages: `GET/POST /api/messages`; outbound email via Resend and consent-gated SMS via Twilio.
- AI: `POST /api/ai/chat` and `POST /api/ai/summary` via xAI.

All application integrations run server-side. Tenant-scoped booking and message reads/writes use the existing transaction-local PostgreSQL RLS context.

## 5. Before production launch

1. Apply both migrations and configure the owner allowlist and non-secret deployment settings in the hosting platform. Do not add provider secrets until the security checks below pass.
2. Verify the Supabase connection uses `app_user`, not the database owner.
3. Verify the Resend sender domain and Twilio number/registration for the countries you will message.
4. Configure Stripe live-mode keys and live webhook signing secrets only after test-mode checkout, refunds, Connect onboarding, and webhook retries pass.
5. Verify the allowlisted Google account can sign in and a second Google account is denied; test unauthenticated API access, cross-tenant ID substitution, RLS enforcement, prompt-injection attempts, and secret-leak checks.
6. Keep Stripe in test mode and set provider-side spend caps/alerts before adding xAI, Twilio, or Resend credentials.
