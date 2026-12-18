# Security Research: Exposing JC Scoreboard via Cloudflare Tunnel

**Date of research:** December 2026 (all "current" statements checked 2026-12-17/18)
**Project:** JC Scoreboard — zero-backend static PWA (React 19.3.1, Vite 8.4.1, Dexie 4.4.7), multi-stage Docker build (`node:24-alpine` → `nginx:1.27-alpine`), compose publishes `${HOST_PORT:-8080}:80`, image on GHCR. Plan: expose via Cloudflare Tunnel.

**Method & source tiers.** Primary sources = vendor docs/blogs/advisory pages/registries (nginx.org, nodejs.org, Cloudflare docs/blog, GitHub advisory DB, Docker Hub API, OSV.dev API, npm registry). Secondary = community/industry blogs, used for commentary and clearly marked. I also ran independent checks myself: `npm audit` (0 vulns), OSV.dev API exact-version queries (0 matching vulns for all four pinned frontend deps), Docker Hub tag API, nginx.org download index. Claims are tagged **[P]** (primary) or **[S]** (secondary). Where no authoritative source exists, that is stated explicitly.

---

## 1. Cloudflare Tunnel exposure hardening

### 1a. Recommended practices & known pitfalls

**The tunnel is transport, not authentication or header injection.** A named tunnel's public hostname is reachable from the internet by default; nothing in the tunnel itself restricts *who* may connect or adds security headers. You must choose an authorization layer (Cloudflare Access, app-level auth) and keep security headers at the origin or edge. [P: https://developers.cloudflare.com/reference-architecture/design-guides/secure-application-delivery/] [S: https://www.ssdnodes.com/learn/is-cloudflare-tunnel-secure]

**Pitfall 1 — origin still reachable directly (highest priority for this project).** The tunnel does not close anything on the host. Two specific risks apply to JC Scoreboard as currently configured:

- **Docker published ports bypass host firewalls.** Docker's packet-filtering docs (quoted by [S: https://www.ssdnodes.com/learn/is-cloudflare-tunnel-secure]) state that when a container port is published, "Packets are routed before the firewall rules can be applied, effectively ignoring your firewall configuration." The current `app/compose.yaml` has `ports: - "${HOST_PORT:-8080}:80"`, which binds **0.0.0.0:8080** — reachable from the internet even with ufw/nftables denying 8080, and even though Cloudflare sits in front. If `cloudflared` runs on the host, bind loopback: `"127.0.0.1:${HOST_PORT:-8080}:80"`. Better: run `cloudflared` as a compose service on the same Docker network targeting `http://web:80` and publish **no** port at all. [P (Docker docs, via secondary quote): https://www.ssdnodes.com/learn/is-cloudflare-tunnel-secure]
- **Verify from outside:** `curl -v --connect-timeout 5 http://<host-ip>:8080/` from an external machine must fail (connection refused/timeout). [S: https://www.urhoba.net/en/post/cloudflare-guide-cloudflare-tunnel-and-origin-exposure]

**Pitfall 2 — origin IP leakage.** The origin IP can leak via old DNS records, certificate transparency logs, mail/SSH on the same IP, or provider default hostnames; anyone with the IP can bypass Cloudflare entirely (and with it WAF, Access, rate limiting). Cloudflare's own Authenticated Origin Pulls docs warn: "anyone who discovers your origin server's IP address can send requests directly, bypassing Cloudflare." [P, via: https://www.ssdnodes.com/learn/is-cloudflare-tunnel-secure] Allowing only Cloudflare IP ranges at your firewall is *not* sufficient proof a request came through your account — those ranges are shared by all Cloudflare customers, and the global AOP certificate only proves "came from Cloudflare's network," not "from your account." Only a tunnel (or your own client cert) closes this. [S: https://andrewbaker.ninja/2026/12/04/how-to-harden-cloudflare-waf-and-stop-origin-bypass/]

**Pitfall 3 — the tunnel token is a password.** For remotely-managed (dashboard) tunnels: "Anyone with access to the token will be able to run the tunnel" — a thief with the token can run their own connector as a replica of your tunnel. Cloudflare recommends rotating the token regularly; keep it out of committed compose files and shell history; protect locally-managed credential files the same way. [P (Cloudflare docs quoted), via: https://www.ssdnodes.com/learn/is-cloudflare-tunnel-secure]

**Pitfall 4 — Access JWT validation is not automatic at the connector.** If you use Access, configure `cloudflared` to validate the `Cf-Access-Jwt-Assertion` JWT (`originRequest.access` in locally-managed ingress, or "Protect with Access" on the dashboard route, which sets `originRequest.access.required: true` + teamName + audTag). A healthy connector or a successful browser sign-in does *not* prove connector-side validation — test JWT rejection separately. Check every other ingress rule on the same tunnel doesn't reach the same service unvalidated. [P: https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/origin-parameters/] [P: https://developers.cloudflare.com/reference-architecture/design-guides/identity-gated-edge/]

**Pitfall 5 — stale cloudflared.** Cloudflare's support policy is **one year from each release date** [P: https://developers.cloudflare.com/cloudflare-one/changelog/tunnel/], and several 2026 fixes were Access/auth-bypass class bugs (§1d). Keep the connector current (latest as of Dec 2026: **2026.12.2**, released 2026-12-17 [P: https://github.com/cloudflare/cloudflared/blob/master/RELEASE_NOTES]).

**Other hygiene:** Quick Tunnels (`trycloudflare.com`) are test-only, not production [P, via: https://www.ssdnodes.com/learn/is-cloudflare-tunnel-secure]; if the origin speaks TLS use `originServerName`/`caPool` rather than `noTLSVerify: true` [P: https://developers.cloudflare.com/tunnel/troubleshooting/https-origins/]; firewall egress needs 7844/tcp+udp to Cloudflare tunnel regions and 443 for updates/Access JWT validation [P: https://github.com/cloudflare/cloudflare-docs/blob/production/src/content/docs/tunnel/configuration/index.mdx]; audit your zone for WAF-bypass exceptions (IP Access allow rules, Skip rules, Page Rules with Disable Security, SSL-downgrade config rules) — they outlive their usefulness [S: https://andrewbaker.ninja/2026/12/04/how-to-harden-cloudflare-waf-and-stop-origin-bypass/].

### 1b. Cloudflare Access (Zero Trust) for gating a public app

- **Free plan: $0 forever, up to 50 users.** Includes Access applications + customizable policies, authentication via IdPs (SAML, OIDC, social IdPs, plus One-Time PIN email auth without any IdP), service tokens for automated clients, and the connector software. Limits on Free: 50 seats, ~24 h log retention, community support only. Pay-as-you-go is $7/user/month above 50. [P: https://www.cloudflare.com/plans/zero-trust-services/] [S (price re-check Oct 2026): https://itsecureops.com/pricing/cloudflare-access-pricing/]
- **How it works for a self-hosted app:** create a *self-hosted* Access Application for the hostname (it carries an AUD tag), add at least one Allow policy (e.g., email domain, One-Time PIN, or your IdP group), then either rely on edge enforcement or add connector-side JWT validation (§1a pitfall 4). Every authenticated user consumes a seat; bypassed paths and service tokens do not. [P: https://developers.cloudflare.com/cloudflare-one/faq/getting-started-faq/] [S: https://haruo.dev/en/blog/how-cloudflare-access-works/] [S: https://everyapp.com/docs/agent/setup/access]
- For a scoreboard you may want it public — Access is optional. If you do gate it, the free tier is sufficient for ≤50 users. Note: a PWA behind Access needs its authenticated users' browsers to complete the login flow; service workers caching API-ish responses should not cache Access-protected content.

### 1c. Do Tunnel-protected origins still need app-layer security headers?

**Yes.** Reasons, in order of weight:

1. The tunnel adds transport encryption and (optionally) Access auth — it adds **no** security headers. CSP/HSTS/nosniff/etc. must come from somewhere: the origin (nginx) or Cloudflare edge (Transform Rules; see §6). [P: https://developers.cloudflare.com/rules/transform/response-header-modification/]
2. Bypass is possible (leaked origin IP, misconfigured firewall — §1a). If someone reaches nginx directly, the only headers that protect them are the ones nginx sends. Defense in depth. [S: https://www.ssdnodes.com/learn/is-cloudflare-tunnel-secure]
3. If you choose *not* to use Access (public app), there is no Cloudflare-enforced auth layer at all; headers + WAF are all you have.
4. Cloudflare's own guidance frames the tunnel as one layer of a "secure application delivery" pattern that still includes origin hardening. [P: https://developers.cloudflare.com/reference-architecture/design-guides/secure-application-delivery/]

Practical note: set each header in **exactly one place** (origin *or* edge) — doing both yields duplicate headers. Since you control nginx.conf anyway, setting them at the origin is the simpler single source of truth; edge rules are the backup for hosts you don't control. [S: https://mysecscan.com/learn/security-headers-cloudflare] [S: https://showdns.net/guides/security-headers-cloudflare]

### 1d. Cloudflare Tunnel CVEs / incidents through Dec 2026

| Item | What | Action | Source |
|---|---|---|---|
| **eMudhra intermediate CA compromise (Oct 2026)** | Private keys of 8 widely-trusted eMudhra intermediates compromised → forged-cert risk for services authenticating endpoints. Cloudflare shipped fixes across products. | **cloudflared ≥ 2026.10.2** (container deployments: update + redeploy the image). | [P: https://blog.cloudflare.com/emudhra-certificate-compromise/] |
| **Access path-normalization bug (VULN-141859)** | Request-path normalization issue when using Access rules — fixed across 2026.8.x patches and 2026.10.0. | Keep cloudflared current. | [P: https://github.com/cloudflare/cloudflared/blob/master/RELEASE_NOTES] |
| **Access bypass via matrix parameters (VULN-170057)** | "Don't bypass access with matrix parameters" — fixed in 2026.11.0. | Keep cloudflared current (≥ 2026.11.0; latest 2026.12.2). | [P: https://github.com/cloudflare/cloudflared/blob/master/RELEASE_NOTES] |
| **CVE-2025-22869** (bundled `golang.org/x/crypto/ssh`) | Scanner-flagged dependency CVE in cloudflared 2025.2.1–2025.5.0. Cloudflare: "because of the way we use the crypto/ssh package we were not affected"; fix shipped in 2025.6.0. | None if current. | [P: https://github.com/cloudflare/cloudflared/issues/1475] |
| **proxy-dns removal (Feb 2026)** | Undocumented `cloudflared proxy-dns` removed from releases due to a vulnerability in an underlying DNS library; core Tunnel service unaffected. | N/A unless you used proxy-dns. | [P: https://developers.cloudflare.com/cloudflare-one/changelog/tunnel/] |
| **Go-dependency CVEs (2025–2026)** | Aggregators list ~27 cloudflared "CVEs", nearly all in bundled Go libs (`x/crypto/ssh`, `x/net/idna` CVE-2026-39821, go-chi IP-spoofing CVE-2026-72815/16/17, etc.), patched by rolling dependency bumps (e.g., 2026.9.1, 2026.10.x, 2026.11.2). | Covered by staying current. | [S aggregator: https://notcve.org/vendors/cloudflare/products/cloudflared/] [P release notes: https://github.com/cloudflare/cloudflared/blob/master/RELEASE_NOTES] |
| Historical: CVE-2023-1314 (installer local priv-esc), CVE-2020-24356 | Pre-2024, local-escalation class; fixed long ago. | N/A if current. | [S: https://notcve.org/vendors/cloudflare/products/cloudflared/] |

**No CVE is on record against the Cloudflare Tunnel *service* itself** (the managed edge side) in this window — the notable items are the client-side (cloudflared) above and the eMudhra trust-store incident. That absence is "no authoritative source found," not a guarantee.

---

## 2. nginx version currency & CVEs

### Current versions (Dec 2026)

- **Stable: 1.30.9** (released 2026-12-09) — [P: https://nginx.org/download/ index; https://github.com/nginx/nginx/releases/tag/release-1.30.9; https://nginx.org/en/CHANGES-1.30]
- **Mainline: 1.31.11** (released 2026-12-09) — [P: https://nginx.org/download/; https://github.com/nginx/nginx/tags]
- Versioning model: odd middle number = mainline (latest features/fixes, "recommended for production" per nginx docs), even = stable (annual cycle, security backports only). [P: https://docs.nginx.com/nginx/admin-guide/installing-nginx/installing-nginx-open-source/ and https://nginx.org/en/download.html]

### Is 1.27.x still receiving security updates? **No — it is EOL.**

- The 1.27 branch's last release was **1.27.5** [P: https://nginx.org/download/ index lists 1.27.0–1.27.5, then jumps to 1.28.0]. The branch was superseded when stable 1.28.0 forked in April 2025 under nginx's annual stable-retirement model [P (model): https://nginx.org/en/docs/introducing_ngin_1.18.html — "Every April, we retire the current stable branch, after which no further bug fixes are made"]. F5's support policy supports only mainline releases from the last two years and the current/prior-two stable branches — 1.27.x qualifies for neither now. [P: https://my.f5.com/manage/s/article/K000139198]
- **Docker official image confirms it:** `nginx:1.27-alpine` was **last updated 2025-04-16** (contains nginx 1.27.5) and has not been rebuilt since — checked via Docker Hub API on 2026-12-17. By contrast `nginx:1.30-alpine` / `1.30.9-alpine` were updated **2026-12-14** and `nginx:1.31-alpine`/`1.31.11-alpine` the same day, tracking the Dec 9 security releases. [P: https://hub.docker.com/v2/repositories/library/nginx/tags/ API]
- **Verdict: bump the serve stage.** Use `nginx:1.30-alpine` (stable, matches your stability posture) or pin `nginx:1.30.9-alpine`; `nginx:1.31-alpine` (mainline) is also current. F5/nginx both recommend the latest branch for most up-to-date security patches. [P: https://my.f5.com/manage/s/article/K000139198] [P: https://docs.nginx.com/nginx/admin-guide/installing-nginx/installing-nginx-open-source/]

### CVEs affecting 1.27.x, mid-2025 → Dec 2026

Source of truth: [P: https://nginx.org/en/security_advisories.html]. **Note: nginx.org does not assign CVSS severity scores** — severity below is from the advisory's own description only; consult NVD/GHSA per-ID for scores. Ranges "include 1.27.x" mean the 1.27 branch sits inside the published vulnerable range; since 1.27.x is EOL, **none of these will ever be fixed in 1.27.x** — fixes land only in 1.28.x+ / 1.30.x+ / 1.31.x branches.

Explicitly listing 1.27.x in the vulnerable range:

| CVE | Issue | Fixed in |
|---|---|---|
| CVE-2025-53859 | Buffer overread in `ngx_mail_smtp_module` | 1.29.1+ |
| CVE-2026-28755 | OCSP result bypass in stream | 1.28.3+, 1.29.7+ |
| CVE-2026-1642 | SSL upstream injection | 1.28.2+, 1.29.5+ |

(and any advisory whose range spans e.g. "0.8.x–1.31.10" technically includes 1.27.x — e.g. the entire Dec 2026 batch below.)

*Pre-window footnote:* CVE-2025-23419 (TLSv1.3 session-resumption RCE, published Jan 2025) affected 1.11.4–1.27.3 and was fixed in **1.27.4** — since your `nginx:1.27-alpine` tag contains 1.27.5, you already have that one fix; everything published after it is unpatched for you. [P: https://nginx.org/en/security_advisories.html]

Dec 2026 batch (fixed 2026-12-09 **only** in 1.30.9 / 1.31.11 — i.e., everything older, including all of 1.27.x and 1.28.x/1.29.x, is vulnerable):

| CVE | Issue (nginx.org description) |
|---|---|
| CVE-2026-137663 | Use-after-free discarding request body (subrequest) |
| CVE-2026-141128 | Segfault in TLS 1.3 keepalive connections |
| CVE-2026-141132 | Buffer overflow with `underscores_in_headers` + FastCGI/SCGI/uwsgi proxying |
| CVE-2026-141133 | Memory disclosure via `$document_root` with NUL chars |
| CVE-2026-141135 | Use-after-free in HTTP/3 with OCSP |
| CVE-2026-141138 | Buffer overflow in `ngx_http_mp4_module` |

[P: https://nginx.org/en/security_advisories.html; https://nginx.org/en/CHANGES-1.30]

Other 2025–2026 CVEs on the same page (all fixed in 1.28.2+–1.31.x, none in 1.27.x): CVE-2026-15176 (alias+rewrite overflow), CVE-2026-93479, CVE-2026-95101 (HTTP/3 body injection), CVE-2026-97629 (TLS session-ticket forgery), CVE-2026-97205 (AIO UAF), CVE-2026-90439, CVE-2026-42533 (map+regex overflow), CVE-2026-60005 (slice module disclosure), CVE-2026-56434 (SSI UAF), CVE-2026-42530, CVE-2026-42055 (proxy_v2/grpc overflow), CVE-2026-48142, CVE-2026-9256 (rewrite overflow), CVE-2026-42926 (HTTP/2 request injection), CVE-2026-42945, CVE-2026-42946, CVE-2026-42934, CVE-2026-40460 (HTTP/3 addr spoofing), CVE-2026-40701, CVE-2026-123634/123007/121810/123633/118899/113425/120993/125283/120967/123640, CVE-2026-132779 (early_data CPU), CVE-2025-53859. Full list with ranges: [P: https://nginx.org/en/security_advisories.html]

**Relevance filter for JC Scoreboard:** your nginx serves static files only (no proxy/fastcgi/scgi/uwsgi, no HTTP/3, no mail/stream modules, no mp4, no AIO, no SSI). Most listed CVEs require one of those modules/directives to be exploitable. But several are config-independent enough (e.g., rewrite/map overflow classes, TLS session-ticket issues) that "static file server" is not a real blast-radius argument — and nginx publishes no severity rankings to triage by. The clean answer is to run a supported branch: **bump to 1.30.9+** and stop reasoning about per-CVE applicability on an EOL branch.

### Does `nginx:1.27-alpine` still get patched?

**No.** Frozen at 2025-04-16 (nginx 1.27.5) per Docker Hub API; it will never contain fixes published after that date (i.e., everything in the tables above). Bump the Dockerfile serve stage to `nginx:1.30-alpine` (or pin `nginx:1.30.9-alpine`). [P: https://hub.docker.com/v2/repositories/library/nginx/tags/; https://nginx.org/en/security_advisories.html]

---

## 3. node:24-alpine currency (build stage)

- **Node 24 "Krypton" lifecycle:** initial release 2025-05-06; Active LTS from 2025-10-28 (24.11.0); **Maintenance LTS from 2026-10-20; End-of-life 2028-04-30.** [P: https://github.com/nodejs/release (release schedule table); https://nodejs.org/en/blog/release/v24.11.0]
- **Security releases on 24.x through Dec 2026** (from the official release plan): 24.13.0 (Jan 13), 24.14.1 (Mar 24), 24.17.0 (Jun 18), 24.18.1 (Jul 29), 24.22.1 (Oct 21), 24.22.3 (Nov 11), **24.24.0 (Dec 9)**. [P: https://github.com/nodejs/Release/issues/1089]
- **The Dec 9, 2026 release (24.24.0) is a security release fixing 16 CVEs: 4 High, 11 Medium, 1 Low** — HTTP/2 use-after-free on `respondWithFD()` stream reset (CVE-2026-143941, High), TLS client-cert `authorized` not reset on renegotiation (CVE-2026-143942, High), bracketed-IPv6 SAN matching bypass (CVE-2026-143943, High), PEM `Proc-Type/DEK-Info` stdin-prompt event-loop block (CVE-2026-143948, High), plus 11 Medium (HTTP/2 session hang/memory, proxy-credential redaction, mTLS resumption/CRL bypasses, `net.Server` blockList dropped on worker transfer, `secureConnection` destroy bypass, permission-model heap-snapshot bypass = Low). [P: https://nodejs.org/en/blog/vulnerability/december-2026-security-releases; https://nodejs.org/en/blog/release/v24.24.0]
- **Applicability to your build stage:** these are overwhelmingly server/TLS-runtime issues (Node serving HTTP/2 or mTLS, parsing untrusted key material, proxy env handling). Your build stage only runs `npm ci` + `vite build` — it never listens, never terminates TLS, never parses attacker-supplied PEM. Practical exposure during build ≈ none; the residual risk is supply-chain (a compromised/malicious dependency executed by `npm ci` runs with the stage's privileges) which no Node patch fixes.
- **Verdict: `node:24-alpine` remains a reasonable build-stage base** — supported to April 2028, actively patched (7 security releases in 2026 alone). Since the floating `24-alpine` tag rebuilds pick up 24.24.0+ automatically on the next image build, your GH Actions build is already current *if it rebuilds from the floating tag* (it does — your Dockerfile uses `node:24-alpine`). Trade-off note: the floating tag means build outputs drift with Node patch versions; if you want reproducibility, pin `node:24.24.0-alpine` (hmm — exact tag naming per Docker Hub `node:24.24.0-alpine`) and bump deliberately. Optional future path: Node 26 "Lithium" is the current Active LTS (since 2026-10-28, EOL 2029-04-30) [P: https://github.com/nodejs/release] — no urgency for a build-only stage.

---

## 4. Frontend dependency CVE check (React 19.3.x / react-dom 19.3.x / Dexie 4.4.x / Vite 8.4.x)

**Independent verification performed 2026-12-17/18 against the actual `app/package-lock.json` versions** (react 19.3.1, react-dom 19.3.1, dexie 4.4.7, vite 8.4.1):

| Check | Result |
|---|---|
| `npm audit` (your run re-confirmed) | **0 vulnerabilities** |
| OSV.dev API exact-version query — react@19.3.1 | **0 matching vulns** [P: https://api.osv.dev/v1/query] |
| OSV.dev API — react-dom@19.3.1 | **0 matching vulns** |
| OSV.dev API — dexie@4.4.7 | **0 matching vulns** |
| OSV.dev API — vite@8.4.1 | **0 matching vulns** |
| Snyk package DB — react-dom | "NO KNOWN SECURITY ISSUES" for latest 19.3.1 [S/P-vendor: https://security.snyk.io/package/npm/react-dom] |
| Snyk package DB — dexie | no vulns in latest 4.4.7 [S/P-vendor: https://security.snyk.io/package/npm/dexie] |

**Your npm-audit result is corroborated; no contradictions found.** Context on the noise you may have seen:

- **React RSC vulnerability wave (Dec 2025 → Oct 2026):** CVE-2025-55182 ("React2Shell", CVSS 10.0, unauthenticated RCE, Dec 3 2025), CVE-2025-55183/55184/67779, CVE-2026-23864, and later GHSA-xqc2-xf4c-x3h3 (Critical RCE, Oct 14 2026) / GHSA-h3gv-c5rc-p453 (High DoS). **All of these affect the `react-server-dom-webpack` / `react-server-dom-parcel` / `react-server-dom-turbopack` packages** (React Server Components / Server Functions), *not* `react`/`react-dom` themselves — and exploitation requires a server rendering RSC. JC Scoreboard is a zero-backend SPA with no RSC packages in the lockfile → **not affected**. [P: https://react.dev/blog/2025/12/03/critical-security-vulnerability-in-react-server-components; https://react.dev/blog/2025/12/11/denial-of-service-and-source-code-exposure-in-react-server-components; https://github.com/react/react/security/advisories]
- **Vite:** OSV lists 31 historical advisories against the `vite` package — essentially all are **dev-server** issues (`server.fs.deny` bypasses, arbitrary file read via WebSocket, etc.; your production deployment doesn't run the dev server at all). The one Critical from Nov 2026 — GHSA-p4f5-76q4-ffq7 / CVE-2026-140097, RCE via `__vite-browser-external` on a network-exposed dev server — affects ≤ 8.3.6 and is **fixed in 8.3.7**, so 8.4.1 is past it. The only 8.4.x-range advisory (GHSA-qppr-rxr4-jjq2 / CVE-2026-140098, `?worker` fs-allow bypass) affected **beta builds only** (8.4.0-beta.1→beta.2), fixed in beta.2. Exact-version OSV query for 8.4.1 returns zero. [P: https://github.com/vitejs/vite/security/advisories; https://github.com/vitejs/vite/security/advisories/GHSA-p4f5-76q4-ffq7; https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=CVE-2026-140097]
- **Dexie:** only historical CVE is CVE-2022-21189 (prototype pollution in `setByKeyPath`, fixed in 3.2.2 / 4.0.0-alpha.3). 4.4.7 is clean. [P: https://github.com/advisories/GHSA-3xgx-r9j4-qw9w; https://nvd.nist.gov/vuln/detail/cve-2022-21189]

**Standing caveat:** all of the above covers *published* advisories only. A zero-day or not-yet-published issue in any of these packages would not appear in npm audit, OSV, or Snyk. That's what the CI scanning (§5) and CSP (§6) are for.

---

## 5. Security scanning tooling (Dec 2026)

### 5a. Dependency CVE scanning (Node/npm)

| Tool | What it is | Cost (private repo) | CI fit | Notes |
|---|---|---|---|---|
| **npm audit** | Built-in; submits dep tree to registry, matches GitHub Advisory DB | Free | `npm audit --audit-level=high` gate | Also `npm audit signatures` for registry-signature/provenance checks — cheap integrity win [P/S: https://techiarvind.com/blog/dependency-scanning-tools-compared/] |
| **OSV-Scanner** (Google) | Official front-end to OSV.dev; scans lockfiles, source, and container images; Apache-2.0 | Free | Official reusable GitHub workflows (PR scan + weekly scheduled scan) | Best free multi-ecosystem gate; `osv-scanner scan -r ./` / `scan -L package-lock.json` [P: https://github.com/google/osv-scanner — via https://techiarvind.com/blog/dependency-scanning-tools-compared/] |
| **Dependabot** (version updates + security updates) | Update PRs + alerting | Version updates free on private repos; **security alerts/dependency-review on private repos require GitHub Code Security** | Native | [S: https://techiarvind.com/blog/dependency-scanning-tools-compared/] |
| **Socket** | Behavior analysis: malware, typosquats, install scripts, risky API use — catches things with no CVE yet | Free tier: 1 seat, 1,000 scans/mo, unlimited repos; Team $25/seat/mo | GitHub App PR comments; `sfw` blocks confirmed-malicious packages at install (free, no API key) | Complements CVE scanning; different threat model [S/P-vendor: https://socket.dev/compare/socket-vs-snyk; https://techiarvind.com/blog/dependency-scanning-tools-compared/] |
| **Snyk Open Source** | CVE DB + remediation advice | Free: 200 tests/mo, 5 projects; Team from $25/mo | `snyk test`, `snyk monitor` | Useful if you want one vendor for deps+code+containers [S: https://techiarvind.com/blog/dependency-scanning-tools-compared/] |

**Recommendation for JC Scoreboard (private repo, $0 budget):** `npm audit` as the baseline gate + **OSV-Scanner** reusable workflows (PR + weekly scheduled) + Dependabot *version* updates (free). Add Socket's `sfw` in front of `npm ci` if you want malware defense — it's free and needs no account. This layers "known CVEs" (npm audit/OSV) over "malicious package" (Socket) threats, which no single tool covers. [S: https://techiarvind.com/blog/dependency-scanning-tools-compared/]

### 5b. Container image scanning

| Tool | Maintainer/license | Strengths | Gotchas |
|---|---|---|---|
| **Trivy** | Aqua, Apache-2.0, free | Breadth: widest OS + language coverage; also secrets, IaC config, SBOM; `aquasecurity/trivy-action` for GH Actions | Exits 0 on findings unless you set `--exit-code N`; `--exit-code 1` makes DB-outage errors and CRITICALs look identical to the job; has `--exit-on-eol` [S (command-tested comparison, Oct 2026): https://secopslog.com — via search result "Trivy vs Grype" tested run] |
| **Grype** (+ Syft for SBOM) | Anchore, Apache-2.0, free | Precision: lower false-positive rate on app-layer packages; fixed exit code 2 for threshold findings (errors exit 1, so CI can distinguish); EPSS/KEV data; native Syft SBOM pairing | Narrower OS coverage at the edges (rare distros) [S: Harness scanner comparison https://developer.harness.io/artifact-registry/3.0/security-and-compliance/scanner-selection; SecOpsLog tested comparison] |
| **docker scan** | Docker/Snyk | — | **Deprecated** (Docker Desktop 4.17, Feb 2023) and removed in 4.19; replaced by `docker scout`. Snyk's Docker Desktop extension EOL'd June 2025. Do not build on it. [P: https://www.docker.com/blog/docker-desktop-4-17-new-development-functionality/; https://updates.snyk.io/end-of-support-for-snyk-docker-desktop-extension-305926/] |

Measured head-to-head (same alpine image, Oct 2026 DBs): both read the Alpine secdb and agreed on all 49 common findings; Grype added 14 NVD-only rows on an EOL distro; severities diverged on 7 OpenSSL rows (Trivy took Red Hat's Low where NVD was deferred, Grype took CISA-ADP's CVSS). For a supported alpine base they converge. [S: "Trivy vs Grype" command-tested comparison by SecOpsLog, published Jul 2026 / updated Oct 2026 — exact URL not captured in search excerpt; treat as secondary and verify before citing externally]

**Recommendation:** **Trivy** in GH Actions (`aquasecurity/trivy-action`, scan the GHCR image post-build, fail on High/Critical with `--exit-code`, `--ignore-unfixed` to cut noise) — it's the de-facto free default and also covers the alpine OS packages your nginx image carries. Grype is the equally-free alternative if you prefer its exit-code semantics or Syft SBOMs. Either beats nothing; `docker scan` is out.

### 5c. SAST for TypeScript/React

| Tool | License/cost (private repo) | Fit |
|---|---|---|
| **CodeQL** (github/codeql-action) | Queries MIT, CLI under GitHub's CodeQL terms — **free only for public repos / research; private repos need GitHub Code Security (~$30/active committer/mo)** [S: https://sasttools.com/open-source-sast-tools/] | `javascript-typescript` with `build-mode: none` works on a Vite/TS repo with no build step; default setup is a settings toggle; diff-aware on PRs; SARIF to Security tab. Best taint analysis if you can pay or the repo is public. [S: https://www.ajayk.sh/blog/semgrep-codeql-github-actions-guide/] |
| **Semgrep CE** | LGPL-2.1 engine, free; `p/default` registry rules under Semgrep Rules License (internal use OK; Opengrep is the open-rules fork) [S: https://sasttools.com/open-source-sast-tools/] | Runs in a pinned container (`semgrep/semgrep:x.y.z`) in GH Actions; `--baseline-commit` for PR-diff-only findings; `--sarif-output` + upload-sarif. CE limitation: single-function analysis (no cross-file taint — that's paid Semgrep Code). [S: https://www.ajayk.sh/blog/semgrep-codeql-github-actions-guide/] |
| **eslint-plugin-security** | Apache-2.0, free, v4.2.1 (Oct 2026) | Node.js-oriented rules (`detect-child-process`, `detect-non-literal-fs-filename`, `detect-eval-with-expression`, `detect-unsafe-regex`); README admits high false-positive rate. Limited value for a pure browser PWA (no child_process/fs in app code). [S: https://sasttools.com/open-source-sast-tools/] |
| **eslint-plugin-react-security** | **Do not use.** Two projects share this name and both are dead: the npm package is v0.1.0 from Dec 2020, 0 dependents, never updated [P: https://www.npmjs.com/package/eslint-plugin-react-security]; Snyk's same-named snyk-labs repo states it "is no longer under active maintenance" and was never the npm package [P: https://github.com/snyk-labs/eslint-plugin-react-security] | — |
| **What to use instead for React security** | eslint-plugin-no-unsanitized (Mozilla, MPL-2.0, free) catches `innerHTML`/`document.write`/`dangerouslySetInnerHTML` sinks; typescript-eslint typed rules (`no-unsafe-argument`, etc.); Semgrep's React rules | Free, maintained, aimed exactly at DOM-XSS sinks in React. [S: https://sasttools.com/open-source-sast-tools/ comparison tables] |

**Recommendation for JC Scoreboard:** for a zero-backend static PWA the realistic SAST targets are DOM-XSS sinks (`dangerouslySetInnerHTML`), `postMessage` handlers, and service-worker fetch/cache logic. Cheapest effective free stack: **Semgrep CE (`p/default` + custom rules) in a pinned container + `eslint-plugin-no-unsanitized` + typescript-eslint** already in your ESLint 10 setup. CodeQL only if the repo goes public or you'll pay for Code Security.

---

## 6. Security header baseline for a static PWA behind Cloudflare

### What Cloudflare can/can't add for you

- **Managed Transforms** (one-click, zone-wide) add only: `x-content-type-options: nosniff`, `x-xss-protection: 1; mode=block` (deprecated — modern guidance is `0`), `x-frame-options: SAMEORIGIN`, `referrer-policy: same-origin`, `expect-ct`. **No CSP, no HSTS, no Permissions-Policy.** [P: https://developers.cloudflare.com/rules/transform/managed-transforms/reference/]
- **Response Header Transform Rules** can set/add/remove *any* response header (up to 30 per rule) — CSP, HSTS, Permissions-Policy included. [P: https://developers.cloudflare.com/rules/transform/response-header-modification/]
- **HSTS** has a dedicated dashboard control: SSL/TLS → Edge Certificates → HTTP Strict Transport Security (max-age, includeSubDomains, preload). [S: https://mysecscan.com/learn/security-headers-cloudflare]
- CSP with per-request **nonces** would need a Worker; for a static cached app shell, **hash-based** CSP is the compatible strict option. [S: https://progressivewebapps.com/security/content-security-policy/]
- **Set each header in exactly one place.** Origin + edge both setting it → duplicate headers. Since you own nginx.conf, set them at the **origin**; treat edge rules as the fallback for bypass scenarios only if you choose. [S: https://mysecscan.com/learn/security-headers-cloudflare]

### Recommended nginx.conf additions (origin)

```nginx
server_tokens off;

# --- security headers (all responses) ---
add_header X-Content-Type-Options "nosniff" always;
add_header X-Frame-Options "DENY" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=()" always;
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;

# CSP — start in Report-Only, flip to enforcing once clean:
add_header Content-Security-Policy-Report-Only "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'" always;
```

Rationale per directive:

- **CSP `default-src 'self'` + `script-src 'self'`**: correct for a Vite production build where all JS is bundled and same-origin; do **not** add `'unsafe-inline'`/`'unsafe-eval'` to script-src. Vite inlines small assets as `data:` URIs, so `img-src`/`font-src` need `data:`. [S: https://labs.copperbaytech.com/hardencheck/guides/csp-react-spa-app.html; https://appinspected.com/guides/content-security-policy-react-vite] `style-src 'self'` alone should work for a plain-CSS build — only add `'unsafe-inline'` if a library injects `<style>` at runtime (test in Report-Only first). [S: https://appinspected.com/guides/content-security-policy-react-vite]
- **`worker-src 'self'`**: governs `serviceWorker.register()` and `new Worker()`; without it the fallback chain (script-src → default-src) still covers `'self'`, but setting it explicitly blocks registering foreign URLs as workers. [P/S: https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy; https://progressivewebapps.com/security/content-security-policy/]
- **`manifest-src`** falls back to `default-src 'self'` already; a blocked manifest makes the PWA non-installable — keep it covered. [S: https://csp-guide.com/posts/csp-for-progressive-web-apps-offline-scripts-and-cached-resources/]
- **`frame-ancestors 'none'`** is the modern clickjacking control; keep `X-Frame-Options: DENY` alongside for legacy browsers. [S: https://labs.copperbaytech.com/hardencheck/guides/csp-react-spa-app.html]
- **PWA-specific gotcha:** a service worker has its **own** CSP, taken from the headers on the `sw.js` response — the page policy does not apply inside it, and a worker-constructed `Response` drops headers unless re-added. Your hand-rolled SW should serve/forward with the same security headers, or at minimum not strip them from cached navigations. [S/P-spec-quoted: https://progressivewebapps.com/security/content-security-policy/]
- **HSTS caution:** irreversible for visitors once seen; enable `includeSubDomains` only after every subdomain serves HTTPS; `preload` only when fully committed. Cloudflare's dedicated HSTS panel avoids duplicate-header conflicts if you ever move it to the edge. [S: https://mysecscan.com/learn/security-headers-cloudflare]
- **Rollout:** ship as `Content-Security-Policy-Report-Only` first, exercise the app (SW updates, IndexedDB writes, manifest install), then rename to enforcing. Report-Only can't be delivered via `<meta>`, and `frame-ancestors` is ignored in meta — header is the only correct place. [S: https://appinspected.com/guides/content-security-policy-react-vite; https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP]
- **Verify:** `curl -I https://<tunnel-hostname>/` — each header exactly once, `server:` no longer leaking version (that's `server_tokens off`). [S: https://mysecscan.com/learn/security-headers-cloudflare]

Note on nginx `add_header` inheritance: headers defined in a `server` block are **not** inherited into `location` blocks that define their own `add_header` — your existing nginx.conf has `add_header Cache-Control` inside several locations, which would silently drop the server-level security headers in those locations. Repeat the security headers inside each location that uses `add_header`, or (cleaner) move Cache-Control management so security headers sit at `server` level with no conflicting location-level `add_header`. [P (nginx docs behavior): https://nginx.org/en/docs/http/ngx_http_headers_module.html — "add_header ... are inherited from the configuration file ... if there are no add_header directives defined on the current level"]

---

## Summary of actionable findings for this repo

1. **`nginx:1.27-alpine` → bump to `nginx:1.30-alpine`** (1.27 tag frozen since 2025-04-16; six CVEs fixed Dec 9 2026 only in 1.30.9/1.31.11). [§2]
2. **compose.yaml `ports:` binds 0.0.0.0:8080 and bypasses host firewalls** — bind `127.0.0.1:8080:80`, or run cloudflared in-compose with no published port. [§1a]
3. **cloudflared: keep ≥ 2026.10.2 minimum (eMudhra), realistically current 2026.12.x** — 2026 had Access-bypass-class fixes (VULN-141859, VULN-170057). [§1d]
4. **Add security headers + `server_tokens off` to nginx.conf** (mind the `add_header` inheritance trap with your existing per-location Cache-Control). [§6]
5. **Frontend deps are clean** — react/react-dom 19.3.1, dexie 4.4.7, vite 8.4.1 all return zero OSV matches; npm audit's 0 is corroborated. The scary 2025–26 React/Vite headlines don't apply to a zero-backend SPA. [§4]
6. **node:24-alpine is fine** (Maintenance LTS to Apr 2028; Dec 2026 security release 24.24.0 picked up automatically by rebuilds). [§3]
7. **Free CI stack:** npm audit + OSV-Scanner workflows + Dependabot version updates; Trivy on the GHCR image; Semgrep CE + eslint-plugin-no-unsanitized for SAST. Avoid `docker scan` (deprecated) and `eslint-plugin-react-security` (abandonware). [§5]
8. **Optional:** Cloudflare Access free tier (≤50 users, $0) if you ever want to gate the scoreboard behind auth; if used, enable connector-side JWT validation and keep the tunnel token secret + rotated. [§1b]
