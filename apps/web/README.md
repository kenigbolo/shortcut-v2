# Shortcut web

Vue 3 + TypeScript SPA for Shortcut v2. Vite, Vue Router, Pinia, Tailwind CSS v4.

## Commands

Run from the repository root so npm hoists into the workspace:

```bash
npm run dev --workspace apps/web      # http://localhost:5173
npm run build --workspace apps/web    # vue-tsc + production bundle
npm run test --workspace apps/web     # Vitest (jsdom, mocked API)
```

## Environment

Copy `.env.example` to `.env` and point the app at the API:

```bash
VITE_API_URL=http://localhost:3000
```

Auth uses httpOnly cookies, so the axios client always sends credentials.

## Structure

- `src/api/client.ts` — axios instance, refresh-once interceptor, typed API helpers.
- `src/stores/` — Pinia auth, profile and ports stores.
- `src/router/index.ts` — routes plus auth/guest navigation guards.
- `src/components/` — app shell, form primitives, inline alerts, skeletons.
- `src/views/` — landing, ports, login, register, profile and 404 views.
- `src/style.css` — design tokens, dark mode, mesh backgrounds and motion.
