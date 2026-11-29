# Deployment decisions (2026-11-29)

**Status:** chosen, not yet implemented. No deployment files or cloud accounts have been created.

## Chosen setup

- **API:** Render free web service (Docker build from `apps/api/Dockerfile`).
- **Web:** Render free static site, built from `apps/web` with `VITE_API_URL` pointing at the API URL.
- **Database:** Neon permanent free-plan Postgres.

## Why this combination

Auth cookies are `httpOnly`, `Secure`, and `SameSite=strict` (`apps/api/src/auth/auth.controller.ts`). Putting web and API on unrelated free hosts would make the browser withhold cookies on the API calls and break login. Render's `*.onrender.com` URLs are same-site and come with HTTPS, so the existing auth design stays unchanged.

Render's own free Postgres expires 30 days after creation and its data is eventually deleted, so the database goes to Neon instead. Neon's free plan is permanent, no card required: 1 GB storage, 100 compute-hours/month, 5 GB egress, compute scales to zero after 5 minutes idle.

## Constraints to accept

- Render free web service: 0.1 CPU / 512 MB RAM, spins down after 15 minutes idle and takes about a minute to wake, 750 free instance-hours/month, 5 GB included bandwidth.
- Neon resumes from scale-to-zero on the next query, typically a few hundred milliseconds.
- This is suitable for a demo or portfolio link, not a production service.

## Work still needed when deployment is implemented

- Add `render.yaml` or equivalent dashboard configuration; no deploy config exists yet.
- Set `DATABASE_URL` (Neon pooled connection string), `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CORS_ORIGIN` (the web URL), and `TRUST_PROXY` so throttling sees real client IPs.
- Build the web bundle once with `VITE_API_URL` set to the API URL; changing it later requires a rebuild.
- `apps/api/Dockerfile` already runs `prisma migrate deploy` at startup. Seed demo data once, then set `RUN_SEED=false`.
- Revisit the CSRF note in `docs/security.md`: adding same-site subdomains is exactly the condition flagged there. The `Origin` allow-list in `apps/api/src/main.ts` remains enforced; consider a double-submit token if more `onrender.com` subdomains are added or `SameSite` is relaxed.

## Fallbacks if limits bite

- Oracle Cloud "Always Free" VM running `docker compose` behind Caddy: always on, no cold starts, but you own patching and backups.
- Google Cloud Run + Neon: larger free tier (2M requests/month, 180k vCPU-seconds), but requires a billing account.
