# Security notes (M0)

## CSRF
Auth uses httpOnly, `SameSite=strict` cookies. No double-submit token or Origin check is enforced beyond an allow-list check on state-changing requests (`apps/api/src/main.ts`), which rejects a request when its `Origin` header is present and not in `CORS_ORIGIN`. This is defense-in-depth only.

Accepted risk for M0: same-site browser requests are protected by `SameSite=strict`. Revisit (add a double-submit CSRF token or strict Origin allowlist) if we add same-site subdomains, non-browser clients, or relax SameSite.

## Throttling
`@nestjs/throttler` is applied only to `/auth/*` (10 req/min/IP by default). Global throttling was removed because it broke normal browsing behind shared IPs. Configure `TRUST_PROXY` when running behind a reverse proxy so per-IP buckets are correct.

## Secrets
`JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` are required; the API fails fast on boot if unset. Never commit `.env`.
