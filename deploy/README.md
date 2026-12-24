# Deploying to your VPS (nginx + Postgres container)

Production setup for one VPS that already runs nginx for other sites. The
stack is four containers; nginx on the host is the only public entry point.

```
                    ┌────────────── VPS ─────────────────────────────┐
 browser ── https ─▶│ nginx :443                                     │
                    │   app.example.com → 127.0.0.1:3000 → web       │
                    │   api.example.com → 127.0.0.1:4000 → api       │
                    │                                                │
                    │   worker  (cron jobs, OTP)   db (postgres:17)  │
                    │   migrate (one-shot, on every up)              │
                    │                                                │
                    │   ./data/uploads  ← API writes files here      │
                    └────────────────────────────────────────────────┘
```

The browser only ever talks to the web app: it calls `/api/*` on its own
origin and the Next.js server forwards those requests to `api` internally
(ADR-0026). The api subdomain exists for Chapa webhooks and direct Bearer
clients (scripts, the future mobile app).

## What runs where

| Service | Image target | Public? | Purpose |
|---|---|---|---|
| `web` | `web` | via nginx → 127.0.0.1:3000 | Next.js: pages, static assets, PWA, `/api/*` proxy |
| `api` | `api` | via nginx → 127.0.0.1:4000 | REST API; writes uploads to `/app/storage` |
| `worker` | `worker` | no | Nightly charge generation, overdue/lease sweeps, OTP + notification delivery (`JOBS_ENABLED=true` here only) |
| `db` | postgres:17-alpine | no (internal network) | Postgres, volume `pms-db-data` |
| `migrate` | `migrate` | no | One-shot `prisma migrate deploy`, runs on every `up` before api/worker start |

## Prerequisites

- Docker Engine + compose plugin (`docker compose version` → v2.x).
- nginx installed and working for your other sites (Debian/Ubuntu layout with
  `sites-available`/`sites-enabled`; adjust paths if you use `conf.d`).
- Two DNS **A records** → this VPS's IPv4 address (add AAAA too if you have IPv6):
  - `app.your-domain` (or the bare domain)
  - `api.your-domain`
- **Workspaces (subdomain tenancy)**: every subscribing organization gets its
  own address, `slug.ROOT_DOMAIN` (the owner's model: `high.rentalo.et` for a
  high-property landlord). Serving those needs one more record:
  - `*.your-domain` **A record** → the same VPS address (a wildcard; each
    `slug` resolves here without per-org DNS edits).
  - Set `ROOT_DOMAIN=your-domain` in `deploy/.env` — the web middleware routes
    `slug.your-domain` to that organization's door, console and portal, and
    the API builds invite links on the same host.
  - TLS: wildcard certificates cannot be issued over HTTP, so use certbot's
    DNS-01 challenge with your DNS provider's plugin, e.g. Cloudflare:
    `certbot certonly --dns-cloudflare --dns-cloudflare-credentials ~/cf.ini \
      -d '*.your-domain' -d 'your-domain' -d 'www.your-domain'`
    (or whichever provider plugin matches your registrar). Certbot renews it
    automatically; nginx serves one `server_name your-domain *.your-domain`
    block with the wildcard cert (see `deploy/nginx/pms.conf`).
  - No wildcard DNS yet? Everything else in this file still works: the apex
    serves the marketing page and signup, and workspaces created meanwhile get
    their addresses the moment the wildcard resolves.
- RAM: **2 GB minimum to run**; the image build needs more — see "Building"
  below if your VPS is small.
- Ports 22/80/443 open; everything else closed. The app publishes only on
  `127.0.0.1`, so it needs no extra firewall rules:
  `ufw allow OpenSSH && ufw allow 80,443/tcp && ufw enable`

## 1. Configure

```bash
git clone https://github.com/michaeltsige/property-management-system-et.git
cd property-management-system-et

cp deploy/.env.production.example deploy/.env
nano deploy/.env
```

In `deploy/.env`:

1. Replace both placeholder hostnames (`app.example.com`, `api.example.com`)
   with your real subdomains.
2. `POSTGRES_PASSWORD` → `openssl rand -hex 24`. The db container and the
   api/worker `DATABASE_URL` are both derived from this one value.
3. `JWT_ACCESS_SECRET` and `FIELD_ENCRYPTION_KEY` → `openssl rand -hex 32`
   each. Losing the encryption key makes stored tenant ID numbers unreadable,
   so back it up somewhere safe (password manager).
4. Leave the three providers on `mock` for testing — payments simulate, OTP
   codes are printed in the worker logs, no email is sent.

## 2. Build and start

```bash
docker compose -f deploy/docker-compose.prod.yml build
docker compose -f deploy/docker-compose.prod.yml up -d
```

`up` runs `migrate` first (api and worker wait for it), then starts
`db → api → web → worker`. Check:

```bash
docker compose -f deploy/docker-compose.prod.yml ps
docker compose -f deploy/docker-compose.prod.yml logs -f api worker
```

The api healthcheck turns green after ~30 s. If `worker` warns
`PAYMENT_PROVIDER=mock in production`, that is expected for a testing
deployment — it is the code telling you real payments are off.

### Building on a small VPS

The `build` step compiles the Next.js app and needs ~2 GB free RAM. On a 1 GB
VPS, either add swap (`fallocate -l 2G /swapfile && chmod 600 /swapfile &&
mkswap /swapfile && swapon /swapfile`) or build the images elsewhere and ship
them:

```bash
docker build --target api -t pms-api . && docker build --target web -t pms-web . \
  && docker build --target worker -t pms-worker . && docker build --target migrate -t pms-migrate .
docker save pms-api pms-web pms-worker pms-migrate | gzip > pms-images.tgz
# scp to the VPS, then: gunzip -c pms-images.tgz | docker load
```

With preloaded images, `docker compose ... up -d` skips the build.

## 3. Seed demo data (optional, testing only)

Skipped by default — a real deployment creates its organization through the
UI. For the testing domain, load the demo organization:

```bash
docker compose -f deploy/docker-compose.prod.yml run --rm migrate prisma db seed
```

Demo login: `owner@demo.test` / `DemoPass123`. Tenant portal logins use
`+251911000001`…`+251911000014`; the mock provider logs message metadata in
production but never OTP bodies — read the code from the `Notification`
payload: `docker compose ... exec db psql -U pms pms_prod -c "select payload,
created_at from \"Notification\" where channel = 'sms' order by created_at
desc limit 5;"`, or run with `NODE_ENV=development` while testing to have OTPs
printed in worker logs.
Demo data
covers thirteen past months (Pagume is never billed); Meskel/Hidar charges
need the "Generate charges" button on the Charges page when the season opens.

To wipe and re-seed later: `docker compose ... down` (keep the volume!),
`docker volume rm pms_pms-db-data`, `up -d`, seed again. `pms_` is the
compose project name prefix.

### 3a. Bootstrap the operator workspace and the demo org (first deploy)

One command, idempotent — it creates the two operator accounts inside the
operator's own organization ("Rentalo HQ" by default; kept separate from the
demo organization, which the same command loads), attaches both as owners so
operator sign-in lands in the organization app with the Platform group in the
nav rail, wires the demo tenant's portal to the SMSEthiopia-whitelisted
number, gives both organizations a Growth subscription (the operator org is
internal and priced null, so console MRR counts only real customers), and
loads the operator organization's starter portfolio (§3b):

```bash
docker compose -f deploy/docker-compose.prod.yml run --rm \
  -e SEED_DEMO_PHONE=+251900644465 \
  migrate sh -c "tsx prisma/seed.ts && tsx prisma/seed-prod.ts && tsx prisma/seed-content.ts"
```

Environment it reads: `SEED_DEMO_PHONE` (the SMSEthiopia-whitelisted number),
`SEED_PLATFORM_ADMIN_EMAILS` (defaults to the two operator addresses), the
optional `SEED_PLATFORM_ADMIN_PASSWORD` — without it, each new administrator
gets a generated password printed **once** in the command output; change it at
first sign-in — and `SEED_OWNER_ORG_NAME` / `SEED_OWNER_ORG_SLUG` (defaults:
"Rentalo HQ" / `rentalo-hq`). Safe to re-run: existing accounts, their
passwords and the operator organization are never re-written (only the
platform flag is ensured and missing memberships are attached), and the
password is printed only for accounts created in that run. An operator account
that already belongs to another organization is left exactly where it is —
one account, one organization.

The Platform console also has its own door at `admin.<ROOT_DOMAIN>`
(`admin.rentalo.addiskart.com` today, `admin.rentalo.et` after the move — the
address derives from ROOT_DOMAIN, like every workspace). Open it, sign in
with an operator account, and you land straight in the three-tab console
(Organizations / Subscriptions / Translations) even though the account also
holds a membership; the main site keeps sending members to their workspace as
before.

### 3b. Operator portfolio content seed (automatic on every deploy)

`prisma/seed-content.ts` fills the operator organization — the same
"Rentalo HQ" / `SEED_OWNER_ORG_NAME` / `SEED_OWNER_ORG_SLUG` knobs as §3a —
with a realistic starter portfolio: five Addis Ababa properties (~26 units
across Bole, Kazanchis, Old Airport, Gerji and Saris), ~24 tenants with
portal accounts, leases billed in the Ethiopian calendar with thirteen
periods of charges and payments (reliable payers, a late payer, partial
payers, one tenant in arrears), vendors, work orders and notices — so the
PMS opens on a portfolio that looks run, not installed. All names, phone
numbers, employers and ID numbers are synthetic; amounts are plausible
market rates, not appraisals.

The deploy workflow (§8) runs it automatically after the health check on
every deploy, and it is safe there because it never creates credentials and
never prints secrets — operator accounts still come from §3a or the signup
flow (accounts created later are attached to the already-populated
organization on the next run). Manual run:

```bash
docker compose -f deploy/docker-compose.prod.yml run --rm migrate sh -c "tsx prisma/seed-content.ts"
```

Properties of the seed:

- **Idempotent and converging.** The portfolio itself is written in one
  transaction guarded by "the organization has no properties yet" — an
  organization that already has content (real or demo) is never touched.
  Charges, payments, enrolments and notifications re-derive from the database
  on every run and resume exactly where an interrupted run stopped; nothing
  is ever double-credited.
- **No secrets.** No accounts, passwords or tokens are created or printed.
- **Disable it:** `SEED_SKIP_CONTENT=1` in `deploy/.env` (it is read inside
  the container), or remove step 5 in `.github/workflows/deploy.yml`.
- **Start over:** the seed only writes into an organization it recognizes as
  empty. To reseed from scratch, delete the organization row (memberships
  cascade; the operator accounts survive) and run the seed again:
  `docker compose -f deploy/docker-compose.prod.yml exec db psql -U pms pms_prod -c "delete from \"Organization\" where slug = 'rentalo-hq';"`
  then re-run the command above.

## 4. nginx + TLS

```bash
sed -i 's/app\.example\.com/app.your-domain/g; s/api\.example\.com/api.your-domain/g' deploy/nginx/pms.conf
sudo cp deploy/nginx/pms.conf /etc/nginx/sites-available/pms.conf
sudo ln -s /etc/nginx/sites-available/pms.conf /etc/nginx/sites-enabled/pms.conf
sudo nginx -t && sudo systemctl reload nginx

sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d app.your-domain -d api.your-domain
```

Certbot converts both blocks to HTTPS with redirects and installs the renewal
timer. Cookies work automatically: nginx forwards `X-Forwarded-Proto: https`
and the app marks session cookies `Secure` (plus `COOKIE_SECURE=true` as a
safety net in `deploy/.env`).

If port 3000/4000 conflicts with another app on this VPS, change only the
**left** side of the ports mapping in `deploy/docker-compose.prod.yml` (e.g.
`127.0.0.1:13000:3000`) and the matching `proxy_pass` in the nginx file.

## 5. Verify

1. `https://app.your-domain` loads; sign in with the demo account.
2. Upload a receipt (Charges → a charge with a PDF/JPEG) — then confirm it
   survived: `ls data/uploads/` (files are `<orgId>/<date>/<uuid>.<ext>`).
   This proves the bind mount works; without it uploads vanish on rebuild.
3. Tenant portal: sign in with `+251911000001`; with mock SMS the OTP is in
   `docker compose -f deploy/docker-compose.prod.yml logs worker`.
4. Direct API check: `curl https://api.your-domain/health` → `{"status":"ok"}`.
5. Platform console door: `https://admin.<your-domain>` shows the operator
   login (never the marketing page); wrong paths there redirect to the
   console itself.

## 6. Backups

Database (nightly cron, e.g. `3 3 * * *`):

```bash
docker compose -f deploy/docker-compose.prod.yml exec -T db \
  pg_dump -U pms pms_prod | gzip > "/root/backups/pms-$(date +%F).sql.gz"
```

Uploads (same cron): `tar czf "/root/backups/pms-uploads-$(date +%F).tgz" data/uploads`

Keep 7–14 days and copy off-box occasionally (scp/rsync to your laptop or any
object storage). To restore: `gunzip -c FILE.sql.gz | docker compose ... exec -T db psql -U pms pms_prod`.

## 7. Updating

```bash
git pull
docker compose -f deploy/docker-compose.prod.yml build
docker compose -f deploy/docker-compose.prod.yml up -d
```

`migrate` re-runs `prisma migrate deploy` on `up`, so new migrations apply
automatically and idempotently. Uploads and the db volume are untouched by
rebuilds; prune old images occasionally (`docker image prune -f`). Or let
GitHub Actions do it after CI passes — §8.

## 8. Deploy from GitHub Actions

`.github/workflows/deploy.yml` runs the §7 sequence over SSH — but only after
the **CI workflow has passed** on the commit (and manually via the Actions tab →
"deploy-vps" → Run workflow, from the main branch). It deploys the exact commit
CI tested, dumps the database to `~/backups` before touching anything, verifies
`/health/ready` on both containers afterwards, and rolls back to the previous
images if the health check never passes. A rollback does **not** undo database
migrations — keep migrations additive.

Set up once:

1. **A deploy SSH user on the VPS** (not root): reusing your existing
   `deployer` user is fine — see the note below on separating the *key*.
   The user needs `docker` group membership (`usermod -aG docker deployer`)
   so compose runs without sudo, and the repo cloned at a known path.
   The repo is public today, so an anonymous https clone also works — but
   prefer a read-only deploy key anyway: it future-proofs the clone if the
   repo goes private, and GitHub allows only one deploy key per repo (a key
   used by another project will be rejected):
   ```bash
   ssh-keygen -t ed25519 -f ~/.ssh/pms_deploy -N "" -C "vps-pms-deploy"
   cat >> ~/.ssh/config <<'EOF'

   Host github-pms
     HostName github.com
     User git
     IdentityFile ~/.ssh/pms_deploy
     IdentitiesOnly yes
   EOF
   chmod 600 ~/.ssh/config ~/.ssh/pms_deploy
   # add ~/.ssh/pms_deploy.pub on GitHub: repo → Settings → Deploy keys (read-only)
   git clone git@github-pms:michaeltsige/property-management-system-et.git ~/apps/pms
   ```
   `deploy/.env` and `data/` live inside the clone and are never touched by
   the workflow (gitignored).
2. **A dedicated SSH key for CI** (`ssh-keygen -t ed25519 -f ~/.ssh/pms_ci -N ""
   -C "github-actions-pms"`), its *public* half appended to
   `~deployer/.ssh/authorized_keys` on the VPS, the *private* half pasted into
   the GitHub repo secret `VPS_SSH_KEY`. Generate a separate key even if the
   user is shared: then this repo's CI cannot be used against your other
   project's key (and vice versa), and revoking either side is one line in
   `authorized_keys`. Verify the host key before writing it down: the
   fingerprint of `ssh-keyscan -t ed25519 <VPS_HOST>` must match
   `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` printed on the VPS.
3. **Repo secrets/variables** (Settings → Secrets and variables → Actions):
   `VPS_HOST` (IP or hostname), `VPS_USER` (`deployer`), `VPS_SSH_KEY`
   (private key, full OpenSSH text), `VPS_KNOWN_HOSTS` (the full
   `ssh-keyscan -t ed25519 <VPS_HOST>` output line — the workflow pins the
   host key and refuses unknown ones), and optional `VPS_PORT` (default 22)
   and variable `VPS_REPO_DIR` (default `/home/deployer/apps/pms`).

**Order matters:** the workflow's trigger (`workflow_run`) only takes effect
once this file is on the default branch. Complete the first deployment by hand
(§2 build + `up -d`, nginx + TLS in §4) *before* merging this workflow to
main — otherwise the first runs would deploy to a server that is not ready
yet and fail. After the first hand deploy works, merge and run
"deploy-vps" once from the Actions tab to watch the log end to end.

What the workflow does per run: `git fetch` + `reset --hard` to the tested SHA
(the VPS clone is never hand-edited — `deploy/.env` is gitignored), a
pre-deploy `pg_dump -Fc` into `~/backups/pms-pre-<sha>.dump` (dumps older than
14 days pruned), `docker compose build` for api/web/worker/migrate, `up -d`
(migrations apply through the one-shot migrate service), health verification,
rollback to the previous images on failure, then pruning of dangling build
layers so the disk does not creep on a small VPS. Builds happen on the VPS —
on a 1 GB box make sure swap exists (§ "Building on a small VPS"), or switch
to docker-save/-load shipping.

**Trust a green deploy only after reading its log.** The remote script ships
base64-encoded inside the ssh command line (the exec-request channel) and is
decoded to `~/pms-deploy.sh` on the VPS — never through an ssh stdin heredoc
or scp, both of which died mid-flight on this box on 2026-12-13: the heredoc
truncated at ~250 of 1,516 bytes, the remote bash executed only through
`echo "deploying"`, exited 0, and both jobs reported *success* while no image
was ever built; scp then stalled ~2m16s and hit "Connection closed". The step
now prints `remote script: <n> bytes` (the full script is ~1.7 KB; the step
fails if it materializes short) and the run must end with a `docker compose ps`
table in the log. A real deploy takes **minutes** (the Docker builds); a
deploy that finishes in seconds has not deployed anything — compare the
image age on the VPS with
`docker images --format '{{.Repository}} {{.CreatedAt}}' | grep pms-`.

## File storage — how it works

- Driver: `local` (default) or `s3` — the layout, checks and access rules
  below are identical for both. local: root `/app/storage` in the api
  container, bind-mounted to `./data/uploads` on the host — survives
  rebuilds, backups are a plain `tar`.
- s3 (ADR-0041): one driver for any S3-compatible store — MinIO on this VPS
  (uncomment the commented service in the compose file, endpoint
  `http://minio:9000`), Cloudflare R2, or AWS S3. Switching is env-only:
  set `STORAGE_DRIVER=s3` + the `S3_*` vars and copy the existing
  `data/uploads` tree into the bucket root once (keys are identical). With
  MinIO, objects live under `./data/minio` instead — back *that* up.
- Layout: `<organizationId>/<upload-date>/<uuid>.<extension>` — filenames are
  never taken from user input, keys are scoped per organization.
- Accepted: PDF, JPEG, PNG, WebP only; the **bytes** are sniffed (magic
  numbers), not the declared MIME type, and the cap is `MAX_UPLOAD_BYTES`
  (10 MB; nginx allows 12m on both hosts).
- Access: files are never served from disk by a public path. They stream back
  through authenticated `/api/v1` endpoints (portal documents, receipts,
  notices), which the browser reaches through the same-origin web proxy —
  so a leaked URL is useless without a session, and every download is
  permission-checked.
- Growth path: the S3-compatible driver is shipped (ADR-0041; R2/MinIO/AWS
  via env only). Local disk with the tar backup above is the durability
  story until you switch.
