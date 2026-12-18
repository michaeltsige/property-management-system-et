'use client';

/**
 * The public marketing page — what an anonymous visitor sees at `/`.
 *
 * Design direction: "the rent ledger you would want to keep". Instead of a
 * broadsheet of hairline rules, mono labels and numbered kickers, the page
 * leads with the product itself: a deep-green hero with one clear headline,
 * a single gold primary action and a paper rent-roll sheet (real rows from a
 * typical month), closed by the billing year as a thirteen-month ribbon that
 * runs along the bottom of the hero. Pagume is the one gold accent there.
 *
 * Type: Plus Jakarta Sans only, self-hosted (ADR-0012); large tight display
 * headings in 800, calm body text in 400/500, tabular figures for money.
 * Colour: the app's own ink greens, brand green and gold, so light and dark
 * both read as the same product the sign-in screen belongs to.
 * Copy rules kept throughout: no em dashes, no "made for Ethiopia" marketing
 * angle, no enumerated language or payment-rail lists, every figure a fact
 * that can be checked in this repo. No gradients, no glass, no pill badges,
 * one primary action per screen. Signed-in visitors never see this page: the
 * root route bounces them to the app or the platform console.
 */

import Link from 'next/link';

import { ETHIOPIAN_MONTH_NAMES } from '@pms/calendar';
import { PLAN_DEFS, type PlanId } from '@pms/shared';

import { Tick } from '@/components/icons';
import { Logo } from '@/components/logo';
import { cn } from '@/lib/utils';

const CONTACT_EMAIL = 'michaeltsige11@gmail.com';

/** The billing year: 12×30 days + Pagume (5 or 6), from @pms/calendar. */
const MONTHS = ETHIOPIAN_MONTH_NAMES.am;
const MONTHS_EN = ETHIOPIAN_MONTH_NAMES.en;

/** Gold primary action on dark green: the one bright button on the page. */
const PRIMARY_ON_DARK =
  'inline-flex h-12 items-center justify-center rounded-lg bg-gold-400 px-6 text-sm font-bold text-ink-950 transition-colors hover:bg-gold-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-400 focus-visible:ring-offset-2 focus-visible:ring-offset-ink-900';

const SECONDARY_ON_DARK =
  'text-sm font-medium text-white/85 underline-offset-4 transition-colors hover:text-white hover:underline';

/** A sample month on the rent-roll sheet: four units, three paid, one due. */
const RENT_ROLL = [
  { unit: 'A-102', tenant: 'Almaz Bekele', amount: 'Br 8,500', paid: true },
  { unit: 'A-204', tenant: 'Dawit Haile', amount: 'Br 12,000', paid: true },
  { unit: 'B-02', tenant: 'Sara Tesfaye', amount: 'Br 9,500', paid: false },
  { unit: 'B-11', tenant: 'Yonas Girma', amount: 'Br 7,000', paid: true },
] as const;

const FEATURES = [
  {
    title: 'Properties, floors and units',
    body: 'Buildings with real floor plans and units with live status: occupied, vacant, on notice or in turnover, in one elevation view.',
  },
  {
    title: 'Tenants and leases',
    body: 'Tenant records with kebele and Fayda ID storage, lease terms in the billing calendar, co-tenants and renewals included.',
  },
  {
    title: 'Charges and arrears',
    body: 'Rent, utilities, service charges and late fees generated per the billing calendar, with arrears aging kept per tenant.',
  },
  {
    title: 'Payments your way',
    body: 'Record cash, bank transfer and online checkout. Every payment lands in the ledger and reaches the tenant receipt.',
  },
  {
    title: 'Maintenance',
    body: 'Work orders with photos and priorities, vendors with rate cards, and a paper trail from request to completion.',
  },
  {
    title: 'Notices and SMS',
    body: "Rent reminders and announcements delivered over SMS and in-app, each in the tenant's own language.",
  },
] as const;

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

/** Unit allowance is tier structure, not a price, safe to show. */
function unitLimitFigure(plan: PlanId): string {
  const limit = PLAN_DEFS[plan].unitLimit;
  return limit === null ? 'Unlimited' : String(limit);
}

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
    a: "It lives in the system's database with scheduled backups, and you can export your properties, tenants, charges and payments at any time.",
  },
] as const;

/** The rent-roll sheet in the hero: a real page of the product, pinned light. */
function RentRollSheet() {
  return (
    <figure className="landing-rise landing-rise-2 w-full max-w-[26.5rem] justify-self-start rounded-2xl bg-[#fbf9f3] p-6 text-[#12211b] shadow-[0_30px_70px_-25px_rgba(0,0,0,0.7)] ring-1 ring-white/10 sm:p-7 lg:justify-self-end">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#12211b]/55">Bole Walk-up rent roll</p>
          <p className="mt-1.5 text-2xl font-extrabold tracking-tight">Meskerem 2019</p>
          <p lang="am" className="mt-0.5 text-sm font-medium text-[#12211b]/55">
            መስከረም 2019
          </p>
        </div>
        <span className="tabular mt-1 shrink-0 rounded-lg bg-[#12211b]/[0.06] px-2.5 py-1 text-xs font-semibold text-[#12211b]/70">
          4 units
        </span>
      </div>

      <ul className="mt-5 divide-y divide-[#12211b]/10 border-y border-[#12211b]/10">
        {RENT_ROLL.map((row) => (
          <li key={row.unit} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">Unit {row.unit}</p>
              <p className="truncate text-xs text-[#12211b]/55">{row.tenant}</p>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <span className="tabular text-sm font-medium">{row.amount}</span>
              <span
                className={cn(
                  'inline-flex w-12 justify-center rounded px-1.5 py-0.5 text-xs font-semibold',
                  row.paid ? 'bg-[#d3ebe1] text-[#124036]' : 'bg-[#f6e3b4] text-[#6f4c09]',
                )}
              >
                {row.paid ? 'Paid' : 'Due'}
              </span>
            </div>
          </li>
        ))}
      </ul>

      <figcaption className="mt-5">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
          <span className="text-sm font-medium text-[#12211b]/65">Collected this month</span>
          <span className="tabular whitespace-nowrap text-sm">
            <span className="text-lg font-extrabold">Br 27,500</span>{' '}
            <span className="text-[#12211b]/50">of Br 37,000</span>
          </span>
        </div>
        <div
          role="img"
          aria-label="A sample rent roll: Br 27,500 collected of Br 37,000"
          className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#12211b]/10"
        >
          <div className="h-full w-[74%] rounded-full bg-[#1d6753]" />
        </div>
      </figcaption>
    </figure>
  );
}

/** A month in the billing-year ribbon that closes the hero. */
function MonthCell({ name, nameEn, index }: { name: string; nameEn: string; index: number }) {
  const isPagume = index === 12;
  return (
    <li
      className={cn(
        'border-r px-1.5 py-5 text-center last:border-r-0',
        isPagume ? 'border-gold-400/30 bg-gold-400/[0.08]' : 'border-white/10',
      )}
    >
      <span className={cn('tabular block text-xs font-medium', isPagume ? 'text-gold-400' : 'text-white/45')}>
        {String(index + 1).padStart(2, '0')}
      </span>
      <span
        lang="am"
        className={cn(
          'mt-1.5 block whitespace-nowrap text-sm font-semibold',
          isPagume ? 'text-gold-400' : 'text-[#f4f1e7]',
        )}
      >
        {name}
      </span>
      <span className={cn('mt-0.5 block text-xs', isPagume ? 'text-gold-400/85' : 'text-white/60')}>
        {nameEn}
      </span>
      <span className={cn('tabular mt-2 block text-xs', isPagume ? 'text-gold-400' : 'text-white/50')}>
        {isPagume ? '5-6 days' : '30 days'}
      </span>
    </li>
  );
}

export function LandingPage() {
  const contactHref = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('Rentalo plan enquiry')}`;
  const year = new Date().getFullYear();

  return (
    <div className="min-h-screen bg-canvas text-body">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-strong"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-30 border-b border-line bg-canvas">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5" aria-label="Rentalo home">
            <Logo size={32} />
            <span className="text-lg font-extrabold tracking-tight text-strong">Rentalo</span>
          </Link>
          <nav
            aria-label="Main"
            className="hidden items-center gap-7 text-sm font-medium text-soft md:flex"
          >
            <a href="#features" className="transition-colors hover:text-strong">Features</a>
            <a href="#billing-year" className="transition-colors hover:text-strong">Billing year</a>
            <a href="#pricing" className="transition-colors hover:text-strong">Plans</a>
            <a href="#faq" className="transition-colors hover:text-strong">Questions</a>
          </nav>
          <div className="flex shrink-0 items-center gap-4">
            <Link
              href="/login"
              className="text-sm font-medium text-body underline-offset-4 transition-colors hover:text-strong hover:underline"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="inline-flex h-9 items-center rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
            >
              Get started
            </Link>
          </div>
        </div>
      </header>

      <main id="main">
        {/* Hero: one headline, one gold action, the rent-roll sheet, then the
            thirteen-month ribbon that closes the dark block. */}
        <section className="overflow-hidden bg-ink-900 text-[#f4f1e7]">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-14 pt-14 sm:px-6 sm:pt-20 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14 lg:pb-20 lg:pt-24">
            <div>
              <p className="landing-rise text-sm font-semibold text-gold-400">
                Property management for landlords
              </p>
              <h1 className="landing-rise landing-rise-1 mt-5 max-w-xl text-balance text-[2.6rem] font-extrabold leading-[1.04] tracking-[-0.032em] text-[#f4f1e7] sm:text-6xl lg:text-[4.2rem]">
                Run your rentals like a business.
              </h1>
              <p className="landing-rise landing-rise-2 mt-6 max-w-lg text-pretty text-base leading-relaxed text-white/75 sm:text-lg">
                Rentalo keeps your properties, tenants, leases, charges and payments in one place, and
                turns each billing month into a short, clear page of your ledger.
              </p>
              <div className="landing-rise landing-rise-3 mt-9 flex flex-wrap items-center gap-x-7 gap-y-4">
                <Link href="/register" className={PRIMARY_ON_DARK}>
                  Create your organization
                </Link>
                <Link href="/login" className={SECONDARY_ON_DARK}>
                  Staff sign in
                </Link>
                <Link href="/portal/login" className={SECONDARY_ON_DARK}>
                  Tenant portal
                </Link>
              </div>
              <p className="landing-rise landing-rise-3 mt-6 text-sm text-white/60">
                Free trial: up to {PLAN_DEFS.trial.unitLimit} units, no card required.
              </p>
            </div>

            <RentRollSheet />
          </div>

          {/* The billing-year ribbon: Meskerem to Pagume, Pagume in gold. */}
          <div className="landing-rise landing-rise-3 border-t border-white/10">
            <div className="mx-auto max-w-6xl px-4 sm:px-6">
              <p className="pt-6 text-sm leading-relaxed text-white/65">
                Meskerem to Pagume, the whole billing year. Every lease, charge and receipt is dated in
                the month it was billed in.
              </p>
              <div
                role="group"
                aria-label="The thirteen billing months"
                tabIndex={0}
                className="landing-ribbon relative overflow-x-auto pb-1 pt-2"
              >
                <ol className="grid min-w-[58rem] grid-cols-[repeat(13,minmax(0,1fr))]">
                  {MONTHS.map((name, index) => (
                    <MonthCell key={name} name={name} nameEn={MONTHS_EN[index]} index={index} />
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </section>

        {/* Features: a quiet two-column listing, no icon grid. */}
        <section id="features" aria-labelledby="features-heading" className="mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-28">
          <div className="grid gap-10 lg:grid-cols-12 lg:gap-8">
            <header className="lg:col-span-4">
              <h2
                id="features-heading"
                className="text-3xl font-bold leading-[1.1] tracking-[-0.03em] text-strong sm:text-4xl"
              >
                Everything a landlord actually does
              </h2>
              <p className="mt-4 max-w-sm text-base leading-relaxed text-soft">
                From the first vacant unit to the last receipt of the month.
              </p>
            </header>
            <div className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:col-span-8">
              {FEATURES.map((feature) => (
                <div key={feature.title} className="border-t border-edge pt-5">
                  <h3 className="text-base font-bold text-strong">{feature.title}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-soft">{feature.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* The billing year explained: the mechanics beside the heading. */}
        <section id="billing-year" aria-labelledby="billing-heading" className="mx-auto max-w-6xl px-4 pb-20 sm:px-6 sm:pb-28">
          <div className="rounded-2xl border border-edge bg-surface px-6 py-10 sm:px-10 sm:py-12">
            <div className="grid gap-8 lg:grid-cols-12 lg:gap-8">
              <div className="lg:col-span-5">
                <h2
                  id="billing-heading"
                  className="text-2xl font-bold leading-[1.15] tracking-[-0.025em] text-strong sm:text-3xl"
                >
                  A billing year that matches the rent
                </h2>
                <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-soft">
                  Twelve months of thirty days, then Pagume with five or six. Every billing period is
                  the same length.
                </p>
              </div>
              <ul className="grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:col-span-7">
                {CALENDAR_POINTS.map((point) => (
                  <li key={point} className="border-l-2 border-gold-500 pl-4 text-[15px] leading-relaxed text-body">
                    {point}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Getting started: a real three-step sequence. */}
        <section aria-labelledby="steps-heading" className="border-t border-line">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-20 sm:px-6 sm:py-24 lg:grid-cols-12 lg:gap-8">
            <header className="lg:col-span-4">
              <h2
                id="steps-heading"
                className="text-3xl font-bold leading-[1.1] tracking-[-0.03em] text-strong sm:text-4xl"
              >
                From sign-up to first rent collected
              </h2>
            </header>
            <ol className="grid gap-10 sm:grid-cols-3 sm:gap-8 lg:col-span-8">
              {ONBOARDING_STEPS.map((step, index) => (
                <li key={step.title}>
                  <span className="tabular text-2xl font-extrabold text-gold-600 dark:text-gold-400" aria-hidden="true">
                    {index + 1}
                  </span>
                  <h3 className="mt-3 text-base font-bold text-strong">{step.title}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-soft">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Plans as a full-width tariff table, every tier readable at once. */}
        <section id="pricing" aria-labelledby="pricing-heading" className="border-y border-line bg-surface py-20 sm:py-24">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div>
                <h2
                  id="pricing-heading"
                  className="text-3xl font-bold leading-[1.1] tracking-[-0.03em] text-strong sm:text-4xl"
                >
                  A tier for every size of portfolio
                </h2>
                <p className="mt-3 max-w-lg text-base leading-relaxed text-soft">
                  Talk to us and we set the monthly figure with you. Billed monthly in ETB.
                </p>
              </div>
              <div className="flex flex-col items-start gap-3 sm:items-end">
                <a
                  href={contactHref}
                  className="inline-flex h-10 items-center rounded-lg border border-edge bg-surface px-5 text-sm font-semibold text-strong transition-colors hover:bg-wash"
                >
                  Contact us for a quote
                </a>
                <p className="text-sm text-soft">
                  Trial plan: up to {PLAN_DEFS.trial.unitLimit} units free, no card required.
                </p>
              </div>
            </div>

            <div className="relative mt-10 overflow-x-auto rounded-xl border border-edge">
              <table className="w-full min-w-[54rem] border-collapse text-left text-sm">
                <thead>
                  <tr>
                    <th
                      scope="col"
                      className="w-[32%] border-b border-edge px-4 py-4 text-sm font-semibold text-strong"
                    >
                      Capability
                    </th>
                    {PLAN_COLUMNS.map((column, i) => (
                      <th
                        key={column.plan}
                        scope="col"
                        className={cn(
                          'border-b border-edge px-3 py-4 text-center text-sm font-bold text-strong',
                          i === 2 &&
                            'bg-brand-50 shadow-[inset_0_3px_0_0_var(--color-gold-500)] dark:bg-brand-900/40',
                        )}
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
                        className="border-b border-line px-4 py-3.5 text-left text-sm font-medium text-body"
                      >
                        {row.label}
                      </th>
                      {row.cells.map((cell, i) => (
                        <td
                          key={i}
                          className={cn(
                            'border-b border-line px-3 py-3.5 text-center',
                            i === 2 && 'bg-brand-50/70 dark:bg-brand-900/30',
                          )}
                        >
                          {cell === INCLUDED ? (
                            <>
                              <Tick
                                className="mx-auto h-4 w-4 text-brand-600 dark:text-brand-300"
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
            <p className="mt-3 text-sm text-soft sm:hidden">Swipe the table sideways to see all five plans.</p>
            <p className="mt-4 text-sm text-soft">
              Billed monthly in ETB, per unit tier. Figures agreed at sign-up.
            </p>
          </div>
        </section>

        {/* Questions: every answer open, no accordion. */}
        <section id="faq" aria-labelledby="faq-heading" className="mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-24">
          <div className="grid gap-10 lg:grid-cols-12 lg:gap-8">
            <header className="lg:col-span-4">
              <h2
                id="faq-heading"
                className="text-3xl font-bold leading-[1.1] tracking-[-0.03em] text-strong sm:text-4xl"
              >
                Questions landlords actually ask
              </h2>
            </header>
            <dl className="grid gap-x-12 sm:grid-cols-2 lg:col-span-8">
              {FAQ_ITEMS.map((item, index) => (
                <div
                  key={item.q}
                  className={cn('border-t border-edge py-6', index === FAQ_ITEMS.length - 1 && 'sm:col-span-2')}
                >
                  <dt className="text-base font-bold text-strong">{item.q}</dt>
                  <dd className="mt-2 max-w-xl text-[15px] leading-relaxed text-soft">{item.a}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Close: deep brand green, one gold action. */}
        <section aria-labelledby="cta-heading" className="bg-brand-700 text-white">
          <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-16 sm:px-6 sm:py-20 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <h2 id="cta-heading" className="text-3xl font-bold leading-[1.1] tracking-[-0.03em] text-white sm:text-4xl">
                Start with the free trial: your first month of paperwork, handled.
              </h2>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-white/80">
                Create your organization, add up to ten units, and see charges, payments and reports
                working end to end.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <Link href="/register" className={PRIMARY_ON_DARK}>
                Create your organization
              </Link>
              <Link href="/login" className={SECONDARY_ON_DARK}>
                Sign in
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-12">
          <div className="flex flex-col gap-4 md:col-span-6">
            <Link href="/" className="flex items-center gap-2.5" aria-label="Rentalo home">
              <Logo size={28} />
              <span className="text-base font-extrabold tracking-tight text-strong">Rentalo</span>
            </Link>
            <p className="max-w-sm text-sm leading-relaxed text-soft">
              Properties, tenants, leases, charges and payments, kept in one system.
            </p>
          </div>
          <nav aria-label="Explore" className="md:col-span-3">
            <p className="text-sm font-semibold text-strong">Explore</p>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li><a href="#features" className="text-soft underline-offset-4 transition-colors hover:text-strong hover:underline">Features</a></li>
              <li><a href="#billing-year" className="text-soft underline-offset-4 transition-colors hover:text-strong hover:underline">Billing year</a></li>
              <li><a href="#pricing" className="text-soft underline-offset-4 transition-colors hover:text-strong hover:underline">Plans</a></li>
              <li><a href="#faq" className="text-soft underline-offset-4 transition-colors hover:text-strong hover:underline">Questions</a></li>
            </ul>
          </nav>
          <nav aria-label="Sign in" className="md:col-span-3">
            <p className="text-sm font-semibold text-strong">Sign in</p>
            <ul className="mt-4 space-y-2.5 text-sm">
              <li><Link href="/login" className="text-soft underline-offset-4 transition-colors hover:text-strong hover:underline">Staff sign in</Link></li>
              <li><Link href="/portal/login" className="text-soft underline-offset-4 transition-colors hover:text-strong hover:underline">Tenant portal</Link></li>
              <li><a href={contactHref} className="text-soft underline-offset-4 transition-colors hover:text-strong hover:underline">Contact</a></li>
            </ul>
          </nav>
        </div>
        <div className="border-t border-line">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-2 px-4 py-4 text-sm text-soft sm:px-6">
            <span>© {year} Rentalo</span>
            <span>Built in Addis Ababa</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
