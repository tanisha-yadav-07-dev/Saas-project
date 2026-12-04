# Shopify connection setup

Slotwise includes a server-side Shopify OAuth authorization-code integration. Merchants connect an existing Shopify shop from their Slotwise dashboard. Shopify access and refresh tokens are encrypted with AES-256-GCM before they are stored in Supabase; tokens and the Shopify client secret are never sent to browser code.

## 1. Create the Shopify app

1. Open the Shopify Dev Dashboard and create an app for Slotwise.
2. Set the app URL to your deployed Slotwise URL, for example `https://your-slotwise-domain.example`.
3. Add this allowed redirection URL exactly:
   `https://your-slotwise-domain.example/api/integrations/shopify/callback`
4. Configure the app's access scopes to match the read-only scopes Slotwise requests:
   `read_products,read_orders,read_inventory`
5. Configure the app for distribution to the merchant stores that will install it. Shopify may require app review or distribution approval before merchants outside your development organization can install it.
6. Copy the app's Client ID and Client secret from the Shopify Dev Dashboard.

Do not put the Client secret in source code or any `NEXT_PUBLIC_*` variable.

## 2. Configure server environment variables

Add these values to the Vercel project for the environments where Shopify will be used:

```env
SHOPIFY_API_KEY=your_shopify_client_id
SHOPIFY_API_SECRET=your_shopify_client_secret
SHOPIFY_SCOPES=read_products,read_orders,read_inventory
SHOPIFY_API_VERSION=2026-10
SHOPIFY_TOKEN_ENCRYPTION_KEY=your_generated_32_byte_base64_key
SITE_URL=https://your-slotwise-domain.example
```

Generate the encryption key on a trusted local machine:

```bash
openssl rand -base64 32
```

The generated value must decode to exactly 32 bytes. Keep it private and stable. If you lose or rotate this key, Slotwise will no longer be able to decrypt the tokens already stored for connected shops; reconnect each shop after a planned key rotation.

Use the same production hostname in `SITE_URL`, Shopify's app URL, and the callback allowlist. Add the corresponding preview URL to Shopify only if you intentionally want to test OAuth on previews.

## 3. Apply the database migrations

Apply the repository migrations to the Supabase project used by Slotwise, in order:

1. `supabase/migrations/0001_init.sql`
2. `supabase/migrations/0002_members.sql`
3. `supabase/migrations/0003_shopify_connections.sql`
4. `supabase/migrations/0004_atomic_mimi_quota.sql`
5. `supabase/migrations/0005_lock_order_status.sql`

The Shopify connection table is intentionally inaccessible to `anon` and `authenticated`; only server-side service-role code can read or write encrypted credentials. Confirm that the project is the one referenced by Slotwise's server environment before applying migrations.

## 4. Connect a shop

1. Sign in to Slotwise as the store owner or an admin.
2. Open the store dashboard.
3. Under **Shopify authorization**, enter the shop's permanent `your-store.myshopify.com` domain.
4. Click **Connect Shopify** and approve the requested read-only permissions on Shopify.

Slotwise verifies Shopify's callback HMAC and a signed, short-lived OAuth state cookie before exchanging the authorization code. The integration requests expiring offline access tokens and stores both access and refresh tokens encrypted. The app-uninstalled webhook is registered after authorization and removes the connection when Shopify reports an uninstall.

## Current integration boundary

This implementation establishes and securely stores Shopify authorization and handles uninstall revocation. It does **not yet import Shopify products/orders into the Slotwise catalog or mirror Shopify checkout**. Those sync and storefront behaviours must be implemented and tested separately before advertising a connected Shopify shop as fully synchronized or selling through Slotwise.
