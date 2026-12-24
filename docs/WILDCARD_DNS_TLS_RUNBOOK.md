# Turning on workspace subdomains — wildcard DNS + TLS runbook

**Target:** `rentalo.addiskart.com` (the live PMS on the Hostinger VPS `2.24.72.110`)
**Goal:** every organization's workspace — `slug.rentalo.addiskart.com` — resolves and serves HTTPS automatically, so a new subscriber's address works the moment the org is created.
**Effort:** ~45 minutes, zero downtime for existing services, every step reversible.
**Written:** 2026-12-20, based on live DNS probes and the repo state at `31d6139` (main); checked into docs/ on 2026-12-21. The ready-to-paste nginx block it references is `deploy/nginx/workspace-443.conf` in this repo.

---

## 0. Why this runbook exists

The subdomain SaaS model you approved in PR #59 is **fully built in the application** and
already live:

- `apps/web/src/middleware.ts` classifies every request's host: apex / unknown → main site,
  `slug.ROOT_DOMAIN` → that organization's workspace (it injects `x-org-slug`, rewrites `/`
  to the sign-in door), `admin.ROOT_DOMAIN` → the platform console (root rewrites to
  `/platform`, foreign paths redirect there, no `x-org-slug` — ADR-0044).
- `apps/web/src/lib/host.ts` + `RESERVED_ORG_SLUGS` (37 reserved labels: `api`, `app`,
  `www`, `mail`, `demo`, `ns1`, `staging`, `test`, …) make collisions with platform names
  impossible.
- Signup/login handoff tickets, workspace-availability checks, invite links — all shipped.
- The repo's nginx file (`deploy/nginx/pms.conf`) already has an HTTP `server` block whose
  regex `server_name` matches `slug.rentalo.addiskart.com`.

What is **not** done (verified from outside on 2026-12-20):

| Piece | State today | Evidence |
|---|---|---|
| DNS record for workspace hosts | **missing** | `dig A zz-notexist-9.rentalo.addiskart.com` → **NXDOMAIN** (no `*.rentalo` record exists) |
| TLS for workspace hosts | **missing** | The VPS cert covers `rentalo.addiskart.com` + `api.rentalo.addiskart.com` only (issued per `deploy/README.md` §4). A wildcard cannot be issued over HTTP at all — Let's Encrypt requires the **DNS-01** challenge for `*` names |
| nginx :443 block for workspaces | **missing** | pms.conf ships the workspace block on :80 only, with instructions to add 443 once a wildcard cert exists |
| `ROOT_DOMAIN` in the VPS `deploy/.env` | **unknown** | The file is gitignored; the compose default is `localhost`, and with `localhost` the middleware treats every host as the main site — the classic silent failure |

Two one-time infra acts (a wildcard **DNS record** + a wildcard **certificate**) plus two
config bits on the VPS (the 443 block + `ROOT_DOMAIN`) turn the whole feature on.

**Verified environment facts (2026-12-20):**

- Zone `addiskart.com` is served by Hostinger's nameservers (`atlas/hyperion.dns-parking.com`,
  registrar: HOSTINGER operations, UAB) — DNS records are managed in **hPanel**.
- The VPS `2.24.72.110` is a Hostinger VPS (PTR: `srv1643898.hstgr.cloud`).
- The zone is small (no mail): apex A → VPS, `www` → apex, `dev` → VPS, `blog` → VPS,
  `rentalo` → VPS, `api.rentalo` → VPS, `_dmarc` TXT `v=DMARC1; p=none;`. No MX, no CAA.
- The app is live: `https://rentalo.addiskart.com/api/v1/public/workspaces/rentalo-hq`
  answers `{"name":"Rentalo HQ","slug":"rentalo-hq"}` — a perfect end-to-end test target.

---

## 1. Step 0 — baseline on the VPS (2 min)

SSH to the VPS (repo path below is `VPS_REPO_DIR`, default `/home/deployer/apps/pms`):

```bash
sudo certbot certificates
# Expect one lineage today:
#   rentalo.addiskart.com  →  rentalo.addiskart.com, api.rentalo.addiskart.com

grep ROOT_DOMAIN ~/apps/pms/deploy/.env || echo "ROOT_DOMAIN is NOT set — you will set it in step 4"
```

---

## 2. Step 1 — the wildcard DNS record (hPanel, 5 min)

In **hPanel → Domains → addiskart.com → DNS / Nameservers → Manage DNS records**, add:

| Type | Name | Points to | TTL |
|---|---|---|---|
| A | `*.rentalo` | `2.24.72.110` | default (3600) |

Notes:

- If the editor rejects `*.rentalo`, type the full form `*.rentalo.addiskart.com` — identical.
  Hostinger's editor accepts leading wildcards (it's the standard recipe in their own
  WordPress-multisite tutorial).
- The existing explicit records (`rentalo`, `api.rentalo`) keep working unchanged: in DNS,
  an exact name always beats the wildcard, and both point at the same IP here anyway.
- Verify from your laptop (allow a minute or two for TTL):

```bash
dig +short A slugtest.rentalo.addiskart.com     # → 2.24.72.110   (was NXDOMAIN)
dig +short A rentalo.addiskart.com               # → 2.24.72.110   (unchanged)
```

**Do not hand out workspace URLs yet.** Between this step and step 3, workspace hosts
resolve but are HTTP-only, and the app's session cookies are `Secure` — login over plain
HTTP silently fails. The feature only becomes usable once steps 2–4 are all done.

---

## 3. Step 2 — the wildcard certificate (DNS-01, 15 min)

A wildcard cert for `*.rentalo.addiskart.com` must be issued via the **DNS-01** challenge:
Let's Encrypt asks you to prove zone control by publishing a TXT record at
`_acme-challenge.rentalo.addiskart.com`. And because certs live 90 days, the TXT dance
must be **automated** — never manual.

### Path A (recommended): stay on Hostinger, automate via the Hostinger DNS API

Hostinger does not have a first-party certbot plugin, but a working community plugin
exists and talks to Hostinger's official DNS API (docs.hostinger.com — DNS zone records
endpoints):

```bash
# 1) API token: hPanel → top-right account icon → API tokens → generate a token.
#    (If your panel shows it under Domains → API, same thing.) Treat it like a password.
# 2) On the VPS — install the plugin next to the existing apt certbot:
sudo apt install python3-pip
sudo pip install --break-system-packages certbot-dns-hostinger
certbot plugins | grep -i hostinger          # must list dns-hostinger

# 3) Credentials file:
sudo install -m 600 /dev/null /root/hostinger.ini
echo "dns_hostinger_api_token = YOUR_TOKEN" | sudo tee -a /root/hostinger.ini

# 4) Issue — separate lineage, existing certs untouched:
sudo certbot certonly \
  --dns-hostinger \
  --dns-hostinger-credentials /root/hostinger.ini \
  --dns-hostinger-propagation-seconds 120 \
  --cert-name rentalo-workspaces \
  -d 'rentalo.addiskart.com' -d '*.rentalo.addiskart.com' \
  --deploy-hook 'systemctl reload nginx'

# 5) Prove the whole renewal path works (staging CA, costs nothing):
sudo certbot renew --dry-run
```

Result: `/etc/letsencrypt/live/rentalo-workspaces/` holds a cert for
`rentalo.addiskart.com` + `*.rentalo.addiskart.com`, and the existing
`certbot.timer` renews it forever (the plugin creates and deletes the TXT record itself).
`sudo certbot certificates` should now show two lineages.

Why `--cert-name rentalo-workspaces` (a separate lineage) instead of expanding the existing
one: if the Hostinger API is ever unavailable at renewal time, only the workspace cert is
at risk; `rentalo` and `api.rentalo` keep renewing over HTTP-01 independently. Single-cert
consolidation (`--expand -d rentalo... -d api... -d '*.rentalo...'` with the plugin) is
possible but couples all three names to the DNS-01 path — not recommended.

Caveats, honestly: it is a small community plugin (Apache-2.0, single maintainer, last
commit Nov 2025). If it ever breaks, fall back to Path B below and reissue — the DNS-01
TXT mechanics are identical.

### Path B (alternative): move the `addiskart.com` zone to Cloudflare (free)

Only worth it if you want Cloudflare anyway (faster API, per-zone scoped tokens). The zone
inventory above is the complete record copy-list; recreate those records **grey-cloud
(DNS only)**, change nameservers in hPanel (Domains → Nameservers → custom), then:

```bash
sudo apt install python3-certbot-dns-cloudflare
# token scoped to addiskart.com only: Zone → DNS → Edit + Zone → Read
sudo certbot certonly --dns-cloudflare --dns-cloudflare-credentials /root/cf.ini \
  --cert-name rentalo-workspaces -d 'rentalo.addiskart.com' -d '*.rentalo.addiskart.com' \
  --deploy-hook 'systemctl reload nginx'
```

Do **not** orange-cloud the wildcard: Universal SSL does not cover a second-level wildcard
(`*.rentalo.addiskart.com`) anyway, and proxying adds a hop in front of the API, which sets
`trust proxy 1` expecting exactly one (`deploy/README.md`, warning box).

### Path C (rejected): `certbot certonly --manual`

Works today, dead in 60–90 days: `--manual` cannot auto-renew, the cert expires silently,
and **every tenant** hits browser warnings at once. A product whose pitch is "your own
address" cannot run on a bi-monthly manual chore. Do not use it.

---

## 4. Step 3 — nginx: serve workspaces on 443 (VPS, 10 min)

A ready-to-paste file ships in this repo: **`deploy/nginx/workspace-443.conf`**. It replaces
the "Workspaces" HTTP block in `/etc/nginx/sites-available/pms.conf` with two blocks:

- `:80` workspace hosts → `301` to HTTPS (nothing on a workspace host needs plain HTTP;
  the wildcard renews via DNS-01, and the certbot-managed `rentalo`/`api` blocks keep
  serving their own `/.well-known/acme-challenge/` HTTP-01 renewals untouched).
- `:443` workspace hosts → `127.0.0.1:3000` with the `rentalo-workspaces` cert, same
  proxy headers and `client_max_body_size 12m` as the repo file.

```bash
# edit /etc/nginx/sites-available/pms.conf: DELETE the old Workspaces :80 block,
# paste the two blocks from nginx-workspace-443.conf in its place
sudo nginx -t && sudo systemctl reload nginx
```

Why nothing else changes: nginx picks the **exact** `server_name` (`rentalo.addiskart.com`,
`api.rentalo.addiskart.com`) before any regex, so the existing blocks — and your other
sites on this box (`dev`, `blog`, apex) — keep winning their own traffic. The new block is
purely a catch-all for `slug.rentalo` hosts that previously had no 443 home.

---

## 5. Step 4 — `ROOT_DOMAIN` in the VPS `deploy/.env` (5 min)

The middleware classifies hosts against `ROOT_DOMAIN` (default `localhost`). If it is not
`rentalo.addiskart.com`, every workspace host is treated as the main site and the doors
never trigger — the feature would look "still broken" even with DNS + TLS perfect.

```bash
grep -q '^ROOT_DOMAIN=' ~/apps/pms/deploy/.env \
  || echo 'ROOT_DOMAIN=rentalo.addiskart.com' >> ~/apps/pms/deploy/.env
docker compose -f ~/apps/pms/deploy/docker-compose.prod.yml up -d   # recreates web + api
docker compose -f ~/apps/pms/deploy/docker-compose.prod.yml exec web printenv ROOT_DOMAIN
# → rentalo.addiskart.com
```

The deploy workflow (GitHub Actions) reads this same gitignored file, so the setting
survives every future deploy.

---

## 6. Step 5 — verify end to end (5 min)

```bash
dig +short A rentalo-hq.rentalo.addiskart.com        # → 2.24.72.110
curl -sI https://rentalo-hq.rentalo.addiskart.com/    # → 200, the "Rentalo HQ" door
```

- The `rentalo-hq` org already exists (the public directory confirmed it today), so this is
  the true production test — no test data needed.
- Matrix to spot-check (all app-side logic, now reachable over https):
  - unknown slug, e.g. `https://no-such-org.rentalo.addiskart.com/` → the "no workspace" door;
  - reserved label, e.g. `https://demo.rentalo.addiskart.com/` → the main-site landing
    (reserved labels can never be workspaces);
  - `https://admin.rentalo.addiskart.com/` → the platform console's own door: signed out
    it shows the operator login (ADR-0044); sign in with an operator account and the
    three-tab console (Organizations / Subscriptions / Translations) opens;
  - `https://api.rentalo.addiskart.com/health` → `{"status":"ok"}` (unchanged).
- Cert: `echo | openssl s_client -connect rentalo.addiskart.com:443 \
  -servername rentalo-hq.rentalo.addiskart.com 2>/dev/null | openssl x509 -noout \
  -ext subjectAltName` → must list `DNS:*.rentalo.addiskart.com`.
- Renewal: `sudo certbot renew --dry-run` green; `systemctl list-timers certbot.timer` active.
- Product test: sign up a new organization (or use Org settings → copy address) and open
  its `https://slug.rentalo.addiskart.com/` — it should work immediately, no DNS edits,
  no cert edits. That is the entire point.

---

## 7. Rollback (if anything goes wrong)

Every step is additive and independent:

- delete the `*.rentalo` record → workspace hosts stop resolving again (platform back to
  exactly today's state);
- comment out the two workspace blocks in pms.conf → `nginx -t && reload`;
- `sudo certbot delete --cert-name rentalo-workspaces` removes the new lineage;
- remove `ROOT_DOMAIN` from `deploy/.env` + `up -d` to undo step 4.
- The existing certs, blocks, containers, and database are never touched by any step.

## 8. Security notes

- `/root/hostinger.ini` (or `cf.ini`): `chmod 600`, root-owned, **never** in the repo
  (Hostinger tokens are account-wide — Path B's Cloudflare tokens can be scoped to one zone,
  which is that path's one real advantage).
- The wildcard covers exactly **one** label: `*.rentalo.addiskart.com` matches
  `foo.rentalo.addiskart.com` but neither `rentalo.addiskart.com` (the apex has its own
  cert) nor `a.b.rentalo.addiskart.com` — which matches the app exactly (`host.ts` treats
  deeper labels as the main site).
- No CAA record exists on the zone, so nothing blocks Let's Encrypt issuance.
- `RESERVED_ORG_SLUGS` is enforced at signup and in the middleware; the DNS wildcard
  cannot hand a platform label to a customer. One reserved label is actively routed:
  `admin.ROOT_DOMAIN` is the platform console's own door (ADR-0044), served by this same
  wildcard block and the app itself.

## Appendix A — observed `addiskart.com` zone (probed 2026-12-20)

| Name | Type | Value |
|---|---|---|
| `addiskart.com` | A | 2.24.72.110 |
| `www.addiskart.com` | CNAME → apex | 2.24.72.110 |
| `dev.addiskart.com` | A | 2.24.72.110 |
| `blog.addiskart.com` | A | 2.24.72.110 |
| `rentalo.addiskart.com` | A | 2.24.72.110 |
| `api.rentalo.addiskart.com` | A | 2.24.72.110 |
| `_dmarc.addiskart.com` | TXT | `v=DMARC1; p=none;` |

No MX, no SPF TXT, no CAA, no AAAA; AXFR refused (expected). **hPanel's record list is
authoritative** — the panel may hold records invisible from outside; consult it before any
nameserver change (Path B only; Path A touches nothing above).

## Appendix B — when `rentalo.et` goes live

Everything above repeats verbatim with `rentalo.addiskart.com` → `rentalo.et`: one
`*.rentalo.et` A record, one `--cert-name rentalo-et-workspaces` certificate, the nginx
regex rewritten, `ROOT_DOMAIN=rentalo.et` in `deploy/.env`. The app was designed for this
swap (ADR-0042); no code changes.

Sources: Hostinger support (dns-parking.com nameserver format; DNS Zone Editor; multisite
wildcard tutorial), `github.com/BackBenchDevs/certbot-dns-hostinger` (usage, credentials
format, propagation option, Nov 2025 activity), `docs.hostinger.com/api-reference` (DNS
record endpoints), Let's Encrypt community (wildcards require DNS-01), and the repo's own
`deploy/README.md` §4 + `deploy/nginx/pms.conf` comments (written for exactly this step).
