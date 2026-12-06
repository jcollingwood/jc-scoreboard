# JC Scoreboard — app

Mobile-first, offline-first scorekeeping PWA (React + Vite + TypeScript,
Dexie/IndexedDB, hand-rolled CSS + service worker). See
`docs/features/mvp-scorekeeping/PLAN.md` for the binding plan.

## Development

```sh
npm install
npm run dev        # dev server on :5173
npm run check      # typecheck + lint + unit tests + e2e tests
```

E2E specs run at a 390×844 mobile viewport. The PWA specs
(`e2e/offline.spec.ts`, `e2e/installability.spec.ts`) run against a
production build served by `vite preview` on :4173 (started automatically by
the Playwright config; service-worker registration is prod-gated).

## Deployment (Docker Compose)

The app is a zero-backend static PWA; deployment is nginx serving the built
bundle via a multi-stage Dockerfile (node build → nginx static serve, with an
SPA fallback). Host port is configurable via `HOST_PORT` (default `8080`).

```sh
cd app
docker compose up -d --build
# → http://localhost:8080
```

Override the host port:

```sh
HOST_PORT=9090 docker compose up -d --build
```

Tear down:

```sh
docker compose down
```

After deploying, the app should install to the home screen and keep working
with the network blocked (offline acceptance criterion — see PLAN.md).