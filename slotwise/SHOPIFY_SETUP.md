# Shopify integration — deferred

Shopify integration is intentionally disabled in Slotwise for now.

The dashboard no longer displays Shopify connection controls, store creation no longer accepts a Shopify domain, and the Shopify OAuth callback/connect and uninstall webhook endpoints have been removed. No Shopify API requests are made by the application.

## Preserved for a future implementation

The existing `shopify_connections` database migration is retained to avoid destructive schema changes or accidental loss of any previously stored connection records. It remains inaccessible to browser roles (`anon` and `authenticated`) and grants access only to the Supabase `service_role`.

When Shopify work resumes, re-audit the current Shopify distribution requirements and implement the appropriate installation flow before restoring any UI. Do not assume the previous OAuth implementation or its configuration is still current.

## Environment cleanup

Remove unused Shopify credentials from the Vercel project's Environment Variables when you are ready to retire the draft app credentials:

- `SHOPIFY_API_KEY`
- `SHOPIFY_API_SECRET`
- `SHOPIFY_SCOPES`
- `SHOPIFY_API_VERSION`
- `SHOPIFY_TOKEN_ENCRYPTION_KEY`

Do not remove `SITE_URL`; Slotwise uses it for other application flows.

Never commit Shopify secrets to the repository or expose them through client-side `NEXT_PUBLIC_*` variables.
