# Rentalo SaaS Playbook

> Operating guide for the SaaS layer of Rentalo: how the plans are packaged,
> how a customer moves from visitor to paying organization, how billing and
> dunning are run while payments are offline, and what to check every month.
> Written for the operator (the person who signs in to the platform console),
> not for the tenant or the landlord.

---

## 1. Positioning

Rentalo is property management **for Ethiopian landlords and small management
companies**: the Ethiopian calendar, four languages, ETB money with minor-unit
precision, telebirr/Chapa payment rails and SMS that actually delivers. The
competitor is not another product — it is the spreadsheet and the notebook.
Every packaging and pricing decision below optimizes for "replace the
spreadsheet", not for feature-list wars.

## 2. Packaging: tiers per unit, not per tenant

The plans (`PLAN_DEFS` in `packages/shared/src/constants.ts`) are tiered by
**unit count** — the industry convention (Buildium, AppFolio, TenantCloud):

| Plan    | Units          | Suggested price (ETB/mo) | Who it is for |
| ------- | -------------- | ------------------------ | ------------- |
| Trial   | up to 10      | 0                        | Evaluation    |
| Starter | up to 50      | 1,500                    | One building, a handful of units |
| Growth  | up to 200     | 4,000                    | A portfolio that needs reports |
| Scale   | unlimited     | 9,000                    | Management companies |
| Custom  | agreed        | quote                    | Enterprises, agencies, SLAs |

Why units, not tenants: units are **stable and countable**; tenants churn with
leases. Per-tenant billing punishes high-turnover landlords (exactly the
customers with the most pain) and tempts owners to under-register occupants.
`unitLimit` is enforced when a unit is created, so an expired or downgraded
customer cannot grow into a plan they have not paid for — the tier boundary is
code, not trust.

**Quoting discipline:** the suggested figures are defaults, not a price list.
The subscription row stores the agreed figure per customer (`priceMonthlyMinor`
— ETB minor units). Discount rules of thumb: annual prepay = one month free;
a landlord in the same building as an existing customer = 10% "neighbor"
discount. Never discount below Starter for a paying org — instead shorten the
trial.

## 3. The funnel

1. **Visit** — the landing page (`/`) states the local-by-construction story
   and the tier structure; every plan card's CTA is *Contact us*, per the
   owner's decision. No self-service checkout exists yet by design: billing is
   offline (invoice / bank transfer), so a human closes every sale anyway.
2. **Trial** — signup creates the org with the Trial plan (10 units, free).
   The first 10 minutes decide the trial: tenant enrolled + first charge
   generated + first payment recorded. If a trial account stalls there for
   3 days, email them — do not wait for the trial to expire.
3. **Paid** — agree the plan and price, then set it in the platform console
   (Organization → Subscription: plan, unitLimit, price, period). The invoice
   is issued offline (bank transfer, or a Chapa payment link for the
   subscription amount — Chapa has no auto-recurring, so each month is a
   manual charge until that changes).
4. **Expansion** — units added organically push the customer toward the next
   tier; the unit limit is the natural upsell trigger ("you're at 48 of 50
   units — Growth also gets you the reports").

## 4. Billing operations (while recurring payments do not exist)

- One row per organization, always current: plan, status, unitLimit, price,
  periodStart/periodEnd. The console's MRR proxy sums `active`/`trialing`
  rows — keep statuses honest or the number lies.
- Statuses: `trialing` → `active` when the first invoice is paid; `past_due`
  from day 8 unpaid; `cancelled` only after the retention attempt fails.
- Invoices: number them simply (`RNT-YYYY-MM-###`), state ETB amounts incl.
  the agreed price, and reference the organization slug. Keep the bank
  account in the invoice footer; reconcile deposits against slugs.
- If Chapa recurring appears later, wire it into the existing subscription
  row — the data model already expects it.

## 5. The dunning ladder (past due)

Day 0 (due date): nothing — grace period per settings.
Day 3: SMS + in-app notice, polite, in the customer's language.
Day 8: mark `past_due` in the console; personal email/phone call; offer the
  annual-prepay option once.
Day 15: **Suspend** the organization (console action) — staff and tenants
  lose access at their next request; data intact. Say this plainly in the
  message, 48h before doing it.
Day 30+: offer a graceful exit (export their data), then **Close** (suspend
  first — closing is final by policy, two-step by design).

Rules: never suspend on a public holiday weekend; never let a past-due
organization slip two cycles without a decision (pay, suspend, or close —
record which in the subscription `notes`).

## 6. Tax humility

Tax numbers in the system are **seed defaults, explicitly unverified** (see
`UNVERIFIED_TAX_DEFAULTS` and `docs/DECISIONS.md`): VAT is commonly cited at
15% but VAT-ability of residential vs commercial rent must be confirmed;
rental-income tax brackets and stamp duty need an accountant before anyone
computes them. Practical rules for the SaaS layer:

- Do not quote "VAT included" to a customer until an accountant has confirmed
  the figure and whether the SaaS fee itself is VAT-able.
- Invoices: amount as agreed; a line "taxes as applicable once confirmed"
  beats a wrong number.
- Never let the system compute a tax automatically that a human has not
  verified — the schema marks every rule `verified: false` for a reason.

## 7. Growth levers (ordered by cost)

1. **Tenant-side word of mouth** — every rent reminder SMS is an ad: tenants
   ask their other landlords "what system sends this?" Keep the tenant
   portal spotless; it sells the product to the next landlord.
2. **Referral credit** — one month free for a successful referral; track
   manually (notes on the subscription row) before building anything.
3. **Building-by-building conquest** — one landlord in a compound often
   manages siblings' units; the 10% neighbor discount exists for this.
4. **Agencies (multi-org customers)** — a manager running portfolios for
   several owners who must not see each other's data is the real
   multi-org-per-user case; today they sign up once per portfolio. When two
   agencies ask, build the org switcher (relax the single-membership rule,
   one switcher UI — tokens already carry the org scope).
5. **Content later** — Amharic-first blog/YouTube on "rent management in
   Ethiopia" once the base is stable; SEO in a language the incumbents ignore.

## 8. The monthly routine (≈2 hours, first Monday)

1. Console → stats: MRR, orgs by status, units, active leases — write the
   four numbers down; a trend beats a snapshot.
2. Subscriptions: every `trialing` older than 14 days → email; every
   `past_due` → the ladder step for its day.
3. New signups last month: did each one get a first charge + payment? If
   not, that is an onboarding defect, not a sales one.
4. Backups: `ls -l ~/backups` (the deploy workflow's pg_dump, 14-day
   retention) and test one restore into a scratch database quarterly.
5. Support inbox and SMS failures (campaign log): response time under 24h.
6. Churn check: any org closed last month → one line in the notes on why.

## 9. Metrics that matter (and only these)

- MRR (console stats; sums active/trialing prices).
- Trial → paid conversion within 30 days.
- Median time from signup to first recorded payment (onboarding health).
- Units per organization (expansion).
- Logo churn per quarter (count closed orgs).

Everything else is vanity. When in doubt, re-read §1: the enemy is the
spreadsheet, not another SaaS.
