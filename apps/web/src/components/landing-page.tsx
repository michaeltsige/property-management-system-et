'use client';

/**
 * The public marketing page — what an anonymous visitor sees at `/`.
 *
 * Design: an editorial "book of record", not a SaaS template (owner rule: no
 * vibecoded look). The product literally keeps ledgers, so the page borrows
 * the furniture of one: a letterhead rule, a mono microline masthead, a lead
 * photo set like a front-page figure with a caption, ruled spec rows instead
 * of icon-card grids, tabular figures for every number, and a colophon
 * footer. The signature exhibit is the billing calendar itself: all thirteen
 * billing months with their day counts, Pagume picked out in gold, Ge'ez
 * names with their English transcriptions beside them (both lists come
 * straight from `@pms/calendar`, the single source of truth; the English
 * line is shown per the owner's ask). Owner copy rules kept throughout: no
 * em dashes anywhere on the page, no "made for Ethiopia" marketing angle,
 * no enumerated language or payment-rail lists. No gradients, no glass, no
 * pill badges, no "most popular" ribbons, one primary action per screen;
 * everything sits on the app's own depth tokens so light and dark both read
 * as the same product the sign-in screen belongs to. Signed-in visitors never
 * see this page: the root route bounces them to the app or the platform
 * console.
 */

import Link from 'next/link';

import { ETHIOPIAN_MONTH_NAMES } from '@pms/calendar';
import { PLAN_DEFS, type PlanId } from '@pms/shared';

import {
  Building3,
  Notification,
  Profile2User,
  ReceiptItem,
  Setting3,
  ShieldSecurity,
  Tick,
  Wallet3,
} from '@/components/icons';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';

const CONTACT_EMAIL = 'michaeltsige11@gmail.com';

/** The billing calendar exhibit: 12×30 days + Pagume (5 or 6). */
const MONTHS = ETHIOPIAN_MONTH_NAMES.am;
const MONTHS_EN = ETHIOPIAN_MONTH_NAMES.en;

/** Unit allowance is tier structure, not a price — safe to show. */
function unitLimitFigure(plan: PlanId): string {
  const limit = PLAN_DEFS[plan].unitLimit;
  return limit === null ? 'Unlimited' : String(limit);
}

/**
 * The ruled index under the hero. Every figure is a product fact checkable in
 * this repo: 13 billing months (packages/calendar), the four plan tiers
 * (PLAN_DEFS), the Trial allowance (PLAN_DEFS), the three collection reports
 * (the plan matrix below). Nothing invented, and nothing enumerated about
 * languages or payment rails (owner copy rule).
 */
const INDEX_ROWS = [
  { label: 'Billing calendar', figure: '13', note: 'months, Pagume included' },
  { label: 'Plan tiers', figure: '4', note: 'Trial, Starter, Growth and Scale' },
  {
    label: 'Trial plan',
    figure: String(PLAN_DEFS.trial.unitLimit),
    note: 'units free, no card required',
  },
  { label: 'Collection reports', figure: '3', note: 'collections, arrears aging, occupancy' },
] as const;

const FEATURE_CARDS = [
  {
    icon: Building3,
    title: 'Properties, floors and units',
    body: 'Buildings with real floor plans and units with live status: occupied, vacant, on notice or in turnover, in one elevation view.',
  },
  {
    icon: Profile2User,
    title: 'Tenants and leases',
    body: 'Tenant records with kebele and Fayda ID storage, lease terms in the billing calendar, co-tenants and renewals included.',
  },
  {
    icon: ReceiptItem,
    title: 'Charges and arrears',
    body: 'Rent, utilities, service charges and late fees generated per the billing calendar, with arrears aging kept per tenant.',
  },
  {
    icon: Wallet3,
    title: 'Payments your way',
    body: 'Record cash, bank transfer and online checkout. Every payment lands in the ledger and reaches the tenant receipt.',
  },
  {
    icon: Setting3,
    title: 'Maintenance',
    body: 'Work orders with photos and priorities, vendors with rate cards, and a paper trail from request to completion.',
  },
  {
    icon: Notification,
    title: 'Notices and SMS',
    body: 'Rent reminders and announcements delivered over SMS and in-app, each in the tenant\'s own language.',
  },
] as const;

/**
 * The rail beside the calendar exhibit: the billing year explained as product
 * mechanics, not marketing (owner copy rule).
 */
const CALENDAR_POINTS = [
  'Every lease, charge and receipt carries its date in the calendar it was billed in.',
  'Twelve months of thirty days keep every billing period the same length.',
  'A short thirteenth month closes the year, and the ledger knows when it runs five days and when six.',
  'Receipts, reports and reminders all read in the same months the rent is billed in.',
] as const;

const ONBOARDING_STEPS = [
  {
    title: 'Create your organization',
    body: 'Sign up, invite your manager or accountant, and set your billing calendar and due day.',
  },
  {
    title: 'Add your portfolio',
    body: 'Properties, floors and units, or import them from a CSV. Tenants enroll on the portal with just their phone.',
  },
  {
    title: 'Run the month',
    body: 'Generate charges in one click, record payments as they arrive, and read the collection and occupancy reports.',
  },
] as const;

/**
 * The tariff sheet. Rows carry the same allowances and feature steps the plan
 * cards always stated — no prices (figures are agreed at sign-up, per the
 * owner decision). `true` renders the included tick; strings render verbatim.
 */
const PLAN_COLUMNS: { plan: PlanId | 'custom'; label: string }[] = [
  { plan: 'trial', label: 'Trial' },
  { plan: 'starter', label: 'Starter' },
  { plan: 'growth', label: 'Growth' },
  { plan: 'scale', label: 'Scale' },
  { plan: 'custom', label: 'Custom & Enterprise' },
];

type PlanCell = boolean | string;
const INCLUDED = true;
const OFF = '-';

const PLAN_ROWS: { label: string; cells: PlanCell[] }[] = [
  {
    label: 'Units included',
    cells: [
      unitLimitFigure('trial'),
      unitLimitFigure('starter'),
      unitLimitFigure('growth'),
      unitLimitFigure('scale'),
      'Your terms',
    ],
  },
  { label: 'Properties, units, tenants and leases', cells: [INCLUDED, INCLUDED, INCLUDED, INCLUDED, OFF] },
  { label: 'Charges, payments and receipts', cells: [INCLUDED, INCLUDED, INCLUDED, INCLUDED, OFF] },
  { label: 'Tenant portal with OTP login', cells: [INCLUDED, INCLUDED, INCLUDED, INCLUDED, OFF] },
  { label: 'Reports: collections, arrears aging, occupancy', cells: [OFF, OFF, INCLUDED, INCLUDED, OFF] },
  { label: 'Notices and SMS delivery', cells: [OFF, OFF, INCLUDED, INCLUDED, OFF] },
  { label: 'Team roles: owner, manager, accountant', cells: [OFF, OFF, INCLUDED, INCLUDED, OFF] },
  { label: 'CSV import for the whole portfolio', cells: [OFF, OFF, OFF, INCLUDED, OFF] },
  { label: 'Priority support', cells: [OFF, OFF, OFF, INCLUDED, OFF] },
  { label: 'Custom onboarding and data migration', cells: [OFF, OFF, OFF, OFF, INCLUDED] },
  { label: 'Tailored invoicing and billing cycle', cells: [OFF, OFF, OFF, OFF, INCLUDED] },
  { label: 'Integrations and service-level agreement', cells: [OFF, OFF, OFF, OFF, INCLUDED] },
];

const FAQ_ITEMS = [
  {
    q: 'How does billing work?',
    a: 'Plans are tiered by the number of units you manage. We agree the monthly figure when you sign up, and invoicing runs monthly in ETB. Contact us for a quote.',
  },
  {
    q: 'Is there a free way to try it?',
    a: 'Yes. The Trial plan is free and includes up to 10 units. No card required, and your data stays when you upgrade.',
  },
  {
    q: 'Can my tenants pay online?',
    a: 'Yes. The tenant portal offers online checkout through the payment providers your organization configures, and cash and bank transfers can be recorded from day one.',
  },
  {
    q: 'Can I bring my records over?',
    a: 'Yes. The Scale plan imports properties, floors and units from a CSV, and the Custom plan adds hands-on migration of your whole portfolio.',
  },
  {
    q: 'What happens to my data?',
    a: 'It lives in the system\'s database with scheduled backups, and you can export your properties, tenants, charges and payments at any time.',
  },
] as const;

/** One month row of the calendar exhibit: Ge'ez name, English transcription, day count. */
function MonthRow({ name, nameEn, index }: { name: string; nameEn: string; index: number }) {
  const isPagume = index === 12;
  return (
    <li
      className={cn(
        'flex items-baseline justify-between gap-3 border-b py-2',
        isPagume ? 'border-gold-500/40' : 'border-white/10',
      )}
    >
      <span className="flex flex-wrap items-baseline gap-x-3">
        <span className={cn('tabular font-mono text-[10px]', isPagume ? 'text-gold-400/70' : 'text-white/55')}>
          {String(index + 1).padStart(2, '0')}
        </span>
        <span className={cn('text-sm', isPagume ? 'text-gold-400' : 'text-white/90')} lang="am">
          {name}
        </span>
        <span className={cn('text-xs', isPagume ? 'text-gold-400/60' : 'text-white/45')}>{nameEn}</span>
      </span>
      <span className={cn('tabular shrink-0 font-mono text-[10px]', isPagume ? 'text-gold-400' : 'text-white/55')}>
        {isPagume ? '5-6 days' : '30 days'}
      </span>
    </li>
  );
}

/** The numbered mono kicker that opens every section — the page's one label voice. */
function Kicker({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p
      className={cn(
        'font-mono text-[11px] font-medium uppercase tracking-[0.22em] text-brand-700 dark:text-brand-300',
        className,
      )}
    >
      {children}
    </p>
  );
}

export function LandingPage() {
  const contactHref = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('Rentalo plan enquiry')}`;
  const year = new Date().getFullYear();

  return (
    <div className="min-h-screen bg-canvas text-body">
      {/* Letterhead rule — the page opens like a printed document. */}
      <div aria-hidden="true" className="border-t-[3px] border-brand-700 dark:border-brand-600" />

      {/* Masthead: a mono microline over the brand row — no glass, no blur. */}
      <header>
        <div className="border-b border-line">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-1.5 sm:px-6">
            <p className="truncate font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-soft">
              Property management for landlords
            </p>
            <p className="hidden shrink-0 font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-soft sm:block">
              Addis Ababa
            </p>
          </div>
        </div>
        <div className="border-b border-edge">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
            <Link href="/" className="flex items-center gap-2.5" aria-label="Rentalo home">
              <Logo size={32} />
              <span className="text-lg font-extrabold tracking-tight text-strong">Rentalo</span>
            </Link>
            <nav
              aria-label="Marketing"
              className="hidden items-center gap-6 text-sm text-body underline-offset-4 hover:underline md:flex"
            >
              <a href="#features" className="transition-colors hover:text-strong hover:underline">Features</a>
              <a href="#local" className="transition-colors hover:text-strong hover:underline">Billing calendar</a>
              <a href="#pricing" className="transition-colors hover:text-strong hover:underline">Plans</a>
              <a href="#faq" className="transition-colors hover:text-strong hover:underline">FAQ</a>
            </nav>
            <div className="flex shrink-0 items-center gap-3">
              <Link
                href="/login"
                className="text-sm font-medium text-body underline-offset-4 transition-colors hover:text-strong hover:underline"
              >
                Sign in
              </Link>
              <Button asChild>
                <Link href="/register">Get started</Link>
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main>
        {/* Hero: the front page — headline, one primary action, then the
            Addis photo set as a lead figure with a caption. */}
        <section className="mx-auto max-w-6xl px-4 pt-14 sm:px-6 sm:pt-20 lg:pt-24">
          <Kicker>Property management · Addis Ababa</Kicker>
          <h1 className="mt-6 max-w-5xl text-balance text-4xl font-extrabold leading-[1.04] tracking-tighter text-strong sm:text-6xl lg:text-[4.25rem]">
            Run your rentals like a business,{' '}
            <span className="text-brand-700 dark:text-brand-300">in the calendar your tenants live by.</span>
          </h1>
          <p className="mt-6 max-w-2xl text-pretty text-base leading-relaxed text-body sm:text-lg">
            Rentalo keeps properties, tenants, leases, charges and payments in one system, and turns each billing
            month into a short, orderly page of the ledger.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
            <Button asChild size="lg">
              <Link href="/register">Create your organization</Link>
            </Button>
            <Link
              href="/login"
              className="text-sm font-medium text-body underline-offset-4 transition-colors hover:text-strong hover:underline"
            >
              Staff sign in
            </Link>
            <Link
              href="/portal/login"
              className="text-sm font-medium text-body underline-offset-4 transition-colors hover:text-strong hover:underline"
            >
              Tenant portal
            </Link>
          </div>

          <figure className="mt-14">
            <div
              role="img"
              aria-label="Crowds along a lakeside promenade at dusk, a tall fountain and the Addis Ababa skyline behind"
              className="aspect-[16/9] rounded-lg border border-edge bg-cover bg-center shadow-card sm:aspect-[21/9]"
              style={{ backgroundImage: "url('/images/login-hero.jpg')" }}
            />
            <figcaption className="mt-3 flex items-baseline justify-between gap-4 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-soft">
              <span>Addis Ababa</span>
              <span aria-hidden="true">Fig. 01</span>
            </figcaption>
          </figure>

          {/* The ruled index: hard figures from the product, ledger-style. */}
          <dl className="mt-10 grid grid-cols-2 border-y border-edge lg:grid-cols-4">
            {INDEX_ROWS.map((row) => (
              <div key={row.label} className="py-6 lg:border-r lg:border-edge lg:px-6 lg:py-7 lg:last:border-r-0 lg:last:pr-0 lg:first:pl-0">
                <dt className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-soft">
                  {row.label}
                </dt>
                <dd className="mt-3">
                  <span className="tabular block text-4xl font-extralight leading-none text-strong sm:text-5xl">
                    {row.figure}
                  </span>
                  <span className="mt-2 block max-w-[14rem] text-xs leading-snug text-muted sm:text-sm">
                    {row.note}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Features as a ruled spec sheet — no icon-card grid. */}
        <section id="features" aria-labelledby="features-heading" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
          <div className="grid gap-10 lg:grid-cols-12 lg:gap-8">
            <header className="lg:col-span-4">
              <Kicker>01 · The product</Kicker>
              <h2
                id="features-heading"
                className="mt-3 text-balance text-2xl font-bold tracking-tight text-strong sm:text-3xl"
              >
                Everything a landlord actually does
              </h2>
              <p className="mt-3 text-pretty text-sm leading-relaxed text-muted">
                From the first vacant unit to the last receipt of the month.
              </p>
            </header>
            <ol className="border-t border-edge lg:col-span-8">
              {FEATURE_CARDS.map((card, index) => (
                <li
                  key={card.title}
                  className="grid gap-1.5 border-b border-line py-5 sm:grid-cols-[11rem_1fr] sm:gap-6"
                >
                  <div className="flex items-start gap-2.5">
                    <span className="tabular font-mono text-xs text-muted">{String(index + 1).padStart(2, '0')}</span>
                    <card.icon className="mt-0.5 h-5 w-5 shrink-0 text-brand-600 dark:text-brand-300" aria-hidden="true" />
                    <h3 className="text-sm font-semibold leading-snug text-strong">{card.title}</h3>
                  </div>
                  <p className="text-sm leading-relaxed text-muted">{card.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* The billing calendar exhibit: the mechanism in the rail, the full
            13-month year set as one ledger. */}
        <section id="local" aria-labelledby="local-heading" className="border-y border-ink-700 bg-ink-900 py-16 sm:py-24">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:gap-8">
            <div className="lg:col-span-5">
              <header>
                <Kicker className="text-brand-300">02 · The billing calendar</Kicker>
                <h2
                  id="local-heading"
                  className="mt-3 text-balance text-2xl font-bold tracking-tight text-white sm:text-3xl"
                >
                  The billing year, kept in full
                </h2>
                <p className="mt-3 text-pretty text-sm leading-relaxed text-white/70">
                  Each month of the year the ledger bills in, with its day count beside it.
                </p>
              </header>
              <ul className="mt-8">
                {CALENDAR_POINTS.map((point, index) => (
                  <li key={point} className="grid grid-cols-[2.25rem_1fr] border-t border-white/15 py-4">
                    <span className="tabular font-mono text-[10px] text-white/55">{String(index + 1).padStart(2, '0')}</span>
                    <p className="text-sm leading-relaxed text-white/80">{point}</p>
                  </li>
                ))}
              </ul>
            </div>
            <div className="lg:col-span-7">
              <figure>
                <ol className="border-t border-white/20">
                  {MONTHS.map((name, index) => (
                    <MonthRow key={name} name={name} nameEn={MONTHS_EN[index]} index={index} />
                  ))}
                </ol>
                <figcaption className="mt-4 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-white/50">
                  Twelve months of thirty days, and Pagume, five or six, to close the year
                </figcaption>
              </figure>
            </div>
          </div>
        </section>

        {/* Getting started: three ledger entries. */}
        <section aria-labelledby="steps-heading" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
          <div className="grid gap-10 lg:grid-cols-12 lg:gap-8">
            <header className="lg:col-span-4">
              <Kicker>03 · Getting started</Kicker>
              <h2
                id="steps-heading"
                className="mt-3 text-balance text-2xl font-bold tracking-tight text-strong sm:text-3xl"
              >
                From sign-up to first rent collected
              </h2>
            </header>
            <ol className="grid gap-10 border-t-2 border-brand-700 pt-12 sm:grid-cols-3 sm:gap-8 lg:col-span-8 dark:border-brand-500">
              {ONBOARDING_STEPS.map((step, index) => (
                <li key={step.title}>
                  {/* The numeral punches through the chapter rule (the bg-canvas
                      box masks the line behind the digits). */}
                  <span
                    className="tabular -mt-14 inline-block bg-canvas pr-3 text-5xl font-extralight leading-none text-brand-700 dark:text-brand-300"
                    aria-hidden="true"
                  >
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <h3 className="mt-4 text-base font-semibold text-strong">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Plans as a tariff sheet — every tier, one table, no prices. */}
        <section id="pricing" aria-labelledby="pricing-heading" className="border-t border-edge bg-wash/60 py-16 dark:bg-ink-950/40 sm:py-24">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="grid gap-10 lg:grid-cols-12 lg:gap-8">
              <header className="lg:col-span-4">
                <Kicker>04 · Plans</Kicker>
                <h2
                  id="pricing-heading"
                  className="mt-3 text-balance text-2xl font-bold tracking-tight text-strong sm:text-3xl"
                >
                  A tier for every size of portfolio
                </h2>
                <p className="mt-3 text-pretty text-sm leading-relaxed text-muted">
                  Talk to us and we set the monthly figure with you.
                </p>
                <Button asChild variant="secondary" className="mt-6">
                  <a href={contactHref}>Contact us for a quote</a>
                </Button>
                <p className="mt-6 flex items-center gap-2 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-brand-700 dark:text-brand-300">
                  <ShieldSecurity className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Trial: up to {PLAN_DEFS.trial.unitLimit} units, free, no card
                </p>
              </header>
              <div className="lg:col-span-8">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[42rem] border-collapse text-sm">
                    <thead>
                      <tr>
                        <th
                          scope="col"
                          className="border-b-2 border-ink-800 py-3 pr-4 text-left font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted dark:border-ink-700"
                        >
                          Capability
                        </th>
                        {PLAN_COLUMNS.map((column, i) => (
                          <th
                            key={column.plan}
                            scope="col"
                            className={
                              i === 2
                                ? 'w-40 border-b-2 border-ink-800 px-2 py-3 text-center text-sm font-semibold text-strong shadow-[inset_0_-3px_0_0_var(--color-gold-500)] dark:border-ink-700'
                                : 'w-40 border-b-2 border-ink-800 px-2 py-3 text-center text-sm font-semibold text-strong dark:border-ink-700'
                            }
                          >
                            {column.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {PLAN_ROWS.map((row) => (
                        <tr key={row.label}>
                          <th
                            scope="row"
                            className="border-b border-line py-3.5 pr-4 text-left font-medium text-body"
                          >
                            {row.label}
                          </th>
                          {row.cells.map((cell, i) => (
                            <td
                              key={i}
                              className={
                                i === 2
                                  ? 'border-b border-line bg-brand-50/70 px-2 py-3.5 text-center dark:bg-brand-900/30'
                                  : 'border-b border-line px-2 py-3.5 text-center'
                              }
                            >
                              {cell === INCLUDED ? (
                                <>
                                  <Tick
                                    className="h-4 w-4 text-brand-600 dark:text-brand-300"
                                    aria-hidden="true"
                                  />
                                  <span className="sr-only">Included</span>
                                </>
                              ) : (
                                <span className="tabular text-faint">{cell}</span>
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-4 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-soft">
                  Billed monthly in ETB, per unit tier. Figures agreed at sign-up
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ as an open Q&A set — every answer visible, no widget chrome. */}
        <section id="faq" aria-labelledby="faq-heading" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
          <div className="grid gap-10 lg:grid-cols-12 lg:gap-8">
            <header className="lg:col-span-4">
              <Kicker>05 · Questions</Kicker>
              <h2
                id="faq-heading"
                className="mt-3 text-balance text-2xl font-bold tracking-tight text-strong sm:text-3xl"
              >
                Questions landlords actually ask
              </h2>
            </header>
            <dl className="grid gap-x-10 sm:grid-cols-2 lg:col-span-8">
              {FAQ_ITEMS.map((item, index) => (
                <div
                  key={item.q}
                  className={cn('border-t border-edge py-6', index === FAQ_ITEMS.length - 1 && 'sm:col-span-2')}
                >
                  <dt className="flex items-baseline gap-3">
                    <span className="font-mono text-[11px] font-medium text-brand-700 dark:text-brand-300">
                      Q{index + 1}
                    </span>
                    <span className="text-sm font-semibold text-strong">{item.q}</span>
                  </dt>
                  <dd className="mt-2.5 pl-7 text-sm leading-relaxed text-muted">{item.a}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Close: the last line of the page, quiet, one primary action. */}
        <section aria-labelledby="cta-heading" className="border-t border-edge">
          <div className="mx-auto grid max-w-6xl items-baseline gap-8 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <h2
                id="cta-heading"
                className="text-balance text-3xl font-extrabold tracking-tight text-strong sm:text-4xl"
              >
                Start with the free trial: your first month of paperwork, handled.
              </h2>
              <p className="mt-3 max-w-xl text-pretty text-sm leading-relaxed text-muted sm:text-base">
                Create your organization, add up to ten units, and see charges, payments and reports working
                end to end.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 lg:col-span-4 lg:justify-end">
              <Button asChild size="lg">
                <Link href="/register">Create your organization</Link>
              </Button>
              <Link
                href="/login"
                className="text-sm font-medium text-body underline-offset-4 transition-colors hover:text-strong hover:underline"
              >
                Sign in
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Colophon — the footer of a document, not a dark slab. */}
      <footer className="border-t-[3px] border-ink-800 dark:border-ink-700">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-12">
          <div className="flex flex-col gap-4 md:col-span-6">
            <Link href="/" className="flex items-center gap-2.5" aria-label="Rentalo home">
              <Logo size={28} />
              <span className="text-base font-extrabold tracking-tight text-strong">Rentalo</span>
            </Link>
            <p className="max-w-sm text-sm leading-relaxed text-muted">
              Properties, tenants, leases, charges and payments, kept in one system.
            </p>
          </div>
          <nav aria-label="Explore" className="md:col-span-3">
            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-muted">Explore</p>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li><a href="#features" className="text-body underline-offset-4 transition-colors hover:text-strong hover:underline">Features</a></li>
              <li><a href="#local" className="text-body underline-offset-4 transition-colors hover:text-strong hover:underline">Billing calendar</a></li>
              <li><a href="#pricing" className="text-body underline-offset-4 transition-colors hover:text-strong hover:underline">Plans</a></li>
              <li><a href="#faq" className="text-body underline-offset-4 transition-colors hover:text-strong hover:underline">FAQ</a></li>
            </ul>
          </nav>
          <nav aria-label="Sign in" className="md:col-span-3">
            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-muted">Sign in</p>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li><Link href="/login" className="text-body underline-offset-4 transition-colors hover:text-strong hover:underline">Staff sign in</Link></li>
              <li><Link href="/portal/login" className="text-body underline-offset-4 transition-colors hover:text-strong hover:underline">Tenant portal</Link></li>
              <li><a href={contactHref} className="text-body underline-offset-4 transition-colors hover:text-strong hover:underline">Contact</a></li>
            </ul>
          </nav>
        </div>
        <div className="border-t border-line">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-2 px-4 py-4 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted sm:px-6">
            <span>© {year} Rentalo</span>
            <span>Built in Addis Ababa</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
