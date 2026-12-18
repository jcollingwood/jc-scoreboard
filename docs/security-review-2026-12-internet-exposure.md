# Security Review — Internet Exposure via Cloudflare Tunnel

Date: 2026-12-17 · Scope: pre-exposure pass of the repo ahead of exposing the
PWA publicly through a Cloudflare Tunnel (cloudflared → host :8080 → nginx
container). Detailed research with ~70 citations:
`docs/security-research-2026-12-cloudflare-tunnel.md`.

Status (2026-12-17, post-review): must-fixes 1–3 + container hardening applied
to the working tree (see D-24); must-fix 4 (cloudflared install) still pending.

## Verdict

**The application code is clean and safe to expose** — zero-backend static PWA,
no XSS sinks, no network egress, no secrets, dependency tree OSV/npm-audit
clean. The concerns are all in the **deployment layer**: an EOL nginx base
image, a firewall-bypassing port binding, and missing response headers.
Fix the 4 items below, then expose.

## Must-fix before exposing

### 1. `compose.yaml` binds 0.0.0.0 and bypasses host firewalls
`ports: "${HOST_PORT:-8080}:80"` publishes on all interfaces. Docker's DNAT
rules are evaluated **before** host firewall (ufw/firewalld) rules, so a
misconfigured or absent firewall exposes the app directly, bypassing Cloudflare
entirely (no WAF, no Access, no edge TLS policy).
**Fix:** `"127.0.0.1:${HOST_PORT:-8080}:80"`, or run cloudflared in-compose and
publish no port at all (cleanest — nothing listens on the host network).

### 2. `nginx:1.27-alpine` is EOL and frozen
Docker Hub shows the tag last updated **2025-04-16** (verified via registry API
2026-12-17); `nginx:1.30-alpine` updated 2026-12-14. The Dec-2026 nginx CVE
batch (CVE-2026-137663, -141128, -141132, -141133, -141135, -141138) plus ~30
more 2025–26 CVEs affect 1.27.x and will never be patched there.
**Fix:** serve stage → `nginx:1.30-alpine`. Node 24 build stage is fine
(Maintenance LTS to 2028, floating tag picks up patches; build stage isn't
exposed).

### 3. No security headers (origin nginx)
Cloudflare Tunnel is transport, not protection — nothing at the edge adds CSP,
HSTS, or Permissions-Policy by default (the one-click Managed Transform adds
only 5 legacy headers). Set at origin:

```nginx
server_tokens off;
add_header X-Content-Type-Options "nosniff" always;
add_header X-Frame-Options "DENY" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;
add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; manifest-src 'self'; worker-src 'self'; connect-src 'self'; frame-ancestors 'none'" always;
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
```

Two gotchas (from research doc §6):
- **nginx `add_header` inheritance:** any location that calls `add_header`
  itself (the existing `Cache-Control` blocks in `nginx.conf`) **silently drops
  all server-level `add_header`s** unless they're repeated or put in a shared
  `include` file.
- **Service workers get their own CSP** from the `sw.js` response headers —
  the same policy applies; `worker-src 'self'` in the page policy covers it.

### 4. Keep cloudflared current
Reported incidents: eMudhra CA compromise (Oct 2026) → cloudflared ≥ 2026.10.2
required; two Access-bypass-class bugs fixed in 2026.8.x–2026.11.0. cloudflared
is not yet installed on this host — install the current release and subscribe
to cloudflared release notifications. If the app should not be world-readable,
Cloudflare Access free tier (≤50 users, One-Time PIN) gates it at the edge.

## Recommended (not blockers)

- **Pin CI actions to commit SHAs** (`publish-image.yml` uses mutable `@v4`/
  `@v3`/`@v6` tags; a force-moved tag would run attacker code with
  `packages: write` on every merge to main). Dependabot can manage the pins.
- **Container hardening** (do alongside the nginx bump):
  `security_opt: ["no-new-privileges:true"]`, `cap_drop: [ALL]`,
  `read_only: true` + `tmpfs: [/var/cache/nginx, /var/run, /tmp]`.
- **Deploy with `IMAGE_TAG=<sha>`**, not the `latest` default, so the deployed
  image is the immutable, reviewed artifact.
- **Ongoing scanning tooling** (free, GitHub-Actions-friendly):
  - Deps: `npm audit` (already clean) + **OSV-Scanner** reusable workflow +
    Dependabot *version* updates.
  - Image: **Trivy** (or Grype) in the publish workflow. `docker scan` is
    deprecated; use `docker scout` if preferred.
  - SAST: **Semgrep CE** + `eslint-plugin-no-unsanitized`.
    Avoid `eslint-plugin-react-security` — abandonware (v0.1.0, 2020).

## Verified clean (evidence)

| Check | Result |
|---|---|
| `npm audit` (lockfile) | 0 vulnerabilities, all severities |
| OSV.dev exact-version queries | 0 vulns: react@19.3.1, react-dom@19.3.1, dexie@4.4.7, vite@8.4.1 |
| Version currency | runtime deps current; only patch/minor behind on dev tools (vite 8.4.4, eslint 10.17.0, prettier 3.10.3, playwright 1.66.0, @types/react 19.3.4); TypeScript 7.1.2 major available but `~6.0.3` pin is intentional |
| XSS / DOM sinks | none — no `innerHTML`/`dangerouslySetInnerHTML`/`eval`/`document.write`/`srcdoc`/`location.href=` sinks in src, public, or built bundle; all user input renders via escaped JSX |
| Network egress | only `fetch()` is in `sw.js`, same-origin-guarded; no XHR/WebSocket/telemetry in bundle |
| Secrets / env | no `.env`, no `VITE_*` vars, no source maps in dist, git history clean (41 commits) |
| Service worker | GET-only, same-origin-only, caches only `ok` responses, version-stamped cache generations pruned on activate, dev modules excluded |
| nginx surface | no `proxy`/`alias`/`autoindex` → no request-smuggling or path-traversal surface; correct cache split (immutable assets / no-cache shell+sw.js) |
| Dockerfile supply chain | `COPY . .` confined to build stage; serve stage copies only `dist/`; `.dockerignore` excludes node_modules/dist/test artifacts |
| CI workflow | no `run:` steps, no untrusted input into action inputs, minimal permissions, gated to `main`, concurrency-guarded |

## Review provenance

- Dependency audit, static checks, Docker Hub tag verification: inline, this session.
- Cloudflare/nginx/CVE/tooling research: researcher subagent, cited report in
  `docs/security-research-2026-12-cloudflare-tunnel.md`; the highest-impact
  claims (nginx 1.27-alpine frozen since 2025-04-16; 1.30-alpine current)
  independently re-verified against the Docker Hub registry API on 2026-12-17.
- Code security review: reviewer subagent (fresh context), full findings in
  session log; headline — no Critical/High/Medium findings.
