'use client';

/**
 * The public marketing page — what an anonymous visitor sees at `/`.
 *
 * Structure: hero over the Addis photo (the same image the sign-in screen
 * uses, so the front door and the app feel like one product), feature grid,
 * the "local by construction" band, a 3-step onboarding story, pricing, FAQ,
 * CTA and footer. The pricing tiers read from `PLAN_DEFS` (names, unit
 * allowances) but show no fixed prices — every plan card carries the same
 * "Contact us" CTA, and the fourth card is the Custom/Enterprise track
 * (owner decision). Signed-in visitors never see this page: the root route
 * bounces them to the app or the platform console.
 */

import Link from 'next/link';

import {
  Building3,
  Global,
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
import { PLAN_DEFS, type PlanId } from '@pms/shared';

const CONTACT_EMAIL = 'michaeltsige11@gmail.com';

/** Unit allowance is tier structure, not a price — safe to show. */
function unitAllowance(plan: PlanId): string {
  const limit = PLAN_DEFS[plan].unitLimit;
  return limit === null ? 'Unlimited units' : `Up to ${limit} units`;
}

const FEATURE_CARDS = [
  {
    icon: Building3,
    title: 'Properties, floors and units',
    body: 'Buildings with real floor plans, units with live status — occupied, vacant, on notice, in turnover — in one elevation view.',
  },
  {
    icon: Profile2User,
    title: 'Tenants and leases',
    body: 'Tenant records with kebele and Fayda ID storage, lease terms in the Ethiopian calendar, co-tenants and renewals included.',
  },
  {
    icon: ReceiptItem,
    title: 'Charges and arrears',
    body: 'Rent, utilities, service charges and late fees generated per billing calendar. Arrears aging per tenant — no spreadsheets.',
  },
  {
    icon: Wallet3,
    title: 'Payments your way',
    body: 'Record cash, bank transfer, telebirr and Chapa. Every payment lands in the ledger and reaches the tenant receipt.',
  },
  {
    icon: Setting3,
    title: 'Maintenance',
    body: 'Work orders with photos and priorities, vendors with rate cards, and a paper trail from request to completion.',
  },
  {
    icon: Notification,
    title: 'Notices and SMS',
    body: 'Rent reminders and announcements delivered over SMS and in-app — in each tenant\'s own language.',
  },
] as const;

const LOCAL_POINTS = [
  'Rent billed in the Ethiopian calendar — Pagume handled, Meskel and Hidar seasons respected.',
  'The interface in English, Amharic, Afaan Oromoo and Tigrinya; tenant messages in their language.',
  'Money in ETB with minor-unit precision — no rounding leaks, no dollar assumptions.',
  'telebirr, Chapa and CBE birr payment rails, with SMS delivery built for Ethiopian numbers.',
] as const;

const ONBOARDING_STEPS = [
  {
    title: 'Create your organization',
    body: 'Sign up, invite your manager or accountant, and set your billing calendar and due day.',
  },
  {
    title: 'Add your portfolio',
    body: 'Properties, floors and units — or import them from a CSV. Tenants enroll on the portal with just their phone.',
  },
  {
    title: 'Run the month',
    body: 'Generate charges in one click, record payments as they arrive, and read the collection and occupancy reports.',
  },
] as const;

const PLAN_CARDS: { plan: PlanId; blurb: string; bullets: readonly string[] }[] = [
  {
    plan: 'starter',
    blurb: 'For a first building or a handful of units.',
    bullets: ['Properties, units, tenants and leases', 'Charges, payments and receipts', 'Tenant portal with OTP login'],
  },
  {
    plan: 'growth',
    blurb: 'For a portfolio that needs the reports to work.',
    bullets: [
      'Everything in Starter',
      'Reports: collections, arrears aging, occupancy',
      'Notices and SMS in four languages',
      'Team roles: owner, manager, accountant',
    ],
  },
  {
    plan: 'scale',
    blurb: 'For property management companies.',
    bullets: ['Everything in Growth', 'Unlimited units and properties', 'CSV import for the whole portfolio', 'Priority support'],
  },
];

const CUSTOM_CARD = {
  blurb: 'For portfolios and companies with their own terms.',
  bullets: [
    'Custom onboarding and data migration',
    'Tailored invoicing and billing cycle',
    'Integrations and service-level agreement',
  ],
} as const;

const FAQ_ITEMS = [
  {
    q: 'How does billing work?',
    a: 'Plans are tiered by the number of units you manage. We agree the monthly figure when you sign up — contact us for a quote. Invoicing is monthly in ETB.',
  },
  {
    q: 'Is there a free way to try it?',
    a: 'Yes — the Trial plan is free and includes up to 10 units. No card required, and your data stays when you upgrade.',
  },
  {
    q: 'Can my tenants pay online?',
    a: 'The tenant portal supports telebirr and Chapa checkout. Online payments go live once your merchant credentials are configured — cash and bank transfers can be recorded from day one.',
  },
  {
    q: 'Does it really work in Amharic?',
    a: 'The whole interface runs in English, Amharic, Afaan Oromoo and Tigrinya, and SMS notices are sent in each tenant\'s chosen language.',
  },
  {
    q: 'What happens to my data?',
    a: 'It lives in the system\'s database with scheduled backups, and you can export your properties, tenants, charges and payments at any time.',
  },
] as const;

function SectionHeading({ kicker, title, body }: { kicker: string; title: string; body?: string }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <p className="text-xs font-semibold uppercase tracking-widest text-brand-700 dark:text-brand-300">{kicker}</p>
      <h2 className="mt-2 text-balance text-3xl font-semibold tracking-tight text-strong sm:text-4xl">{title}</h2>
      {body ? <p className="mt-3 text-pretty text-base text-muted">{body}</p> : null}
    </div>
  );
}

export function LandingPage() {
  const contactHref = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('Rentalo plan enquiry')}`;

  return (
    <div className="min-h-screen bg-canvas text-body">
      {/* Sticky header */}
      <header className="sticky top-0 z-40 border-b border-line bg-canvas/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5" aria-label="Rentalo home">
            <Logo size={36} />
            <span className="text-lg font-semibold tracking-tight text-strong">Rentalo</span>
          </Link>
          <nav className="hidden items-center gap-6 text-sm text-muted md:flex" aria-label="Marketing">
            <a href="#features" className="transition-colors hover:text-body">Features</a>
            <a href="#local" className="transition-colors hover:text-body">Built for Ethiopia</a>
            <a href="#pricing" className="transition-colors hover:text-body">Plans</a>
            <a href="#faq" className="transition-colors hover:text-body">FAQ</a>
          </nav>
          <div className="flex items-center gap-2">
            <Button asChild variant="ghost">
              <Link href="/login">Sign in</Link>
            </Button>
            <Button asChild>
              <Link href="/register">Get started</Link>
            </Button>
          </div>
        </div>
      </header>

      {/* Hero over the Addis photo — the same image as the sign-in screen. */}
      <section className="relative isolate overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-cover bg-center"
          style={{ backgroundImage: "url('/images/login-hero.jpg')" }}
        />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-ink-950/75" />
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-28 lg:py-32">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-white/90">
              <Global className="h-3.5 w-3.5" aria-hidden="true" />
              Property management, made in Addis Ababa
            </p>
            <h1 className="mt-5 text-balance text-4xl font-semibold tracking-tight text-white sm:text-5xl">
              Run your rentals like a business — in the calendar your tenants live by.
            </h1>
            <p className="mt-5 max-w-2xl text-pretty text-lg leading-relaxed text-white/80">
              Rentalo keeps properties, tenants, leases, charges and payments in one place — with the Ethiopian
              calendar, four languages, and the telebirr and Chapa rails Ethiopia actually uses.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button asChild size="lg">
                <Link href="/register">Create your organization</Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="border-white/60 bg-white/10 text-white hover:bg-white/20 hover:text-white"
              >
                <Link href="/login">Sign in</Link>
              </Button>
              <Button asChild size="lg" variant="gold">
                <Link href="/portal/login">Tenant portal</Link>
              </Button>
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/70">
              {['Ethiopian + Gregorian calendars', 'English · አማርኛ · Afaan Oromoo · ትግርኛ', 'Chapa · telebirr · CBE'].map(
                (chip) => (
                  <li key={chip} className="flex items-center gap-1.5">
                    <Tick className="h-4 w-4 text-brand-300" aria-hidden="true" />
                    {chip}
                  </li>
                ),
              )}
            </ul>
          </div>
        </div>
      </section>

      {/* Feature grid */}
      <section id="features" className="mx-auto max-w-6xl px-4 py-20 sm:px-6" aria-labelledby="features-heading">
        <SectionHeading
          kicker="Features"
          title="Everything a landlord actually does, in one system"
          body="From the first vacant unit to the last receipt of the month — no spreadsheet archaeology."
        />
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURE_CARDS.map((card) => (
            <article
              key={card.title}
              className="rounded-2xl border border-line bg-surface p-6 shadow-sm transition-shadow hover:shadow-float"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200">
                <card.icon className="h-6 w-6" aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-base font-semibold text-strong">{card.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{card.body}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Local by construction */}
      <section id="local" className="bg-ink-900 py-20" aria-labelledby="local-heading">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-widest text-brand-300">Built for Ethiopia</p>
            <h2 id="local-heading" className="mt-2 text-balance text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Local by construction, not by translation
            </h2>
            <p className="mt-3 text-pretty text-base text-white/70">
              Ethiopian-first decisions are in the data model, not a language pack bolted on later.
            </p>
          </div>
          <ul className="mt-12 grid gap-5 sm:grid-cols-2">
            {LOCAL_POINTS.map((point) => (
              <li
                key={point}
                className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-5 text-white/85"
              >
                <Tick className="mt-0.5 h-5 w-5 shrink-0 text-brand-300" aria-hidden="true" />
                <span className="text-sm leading-relaxed">{point}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Onboarding in three steps */}
      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6" aria-labelledby="onboarding-heading">
        <SectionHeading
          kicker="Getting started"
          title="From sign-up to first rent collected in three steps"
        />
        <ol className="mt-12 grid gap-5 md:grid-cols-3">
          {ONBOARDING_STEPS.map((step, index) => (
            <li key={step.title} className="rounded-2xl border border-line bg-surface p-6">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white">
                {index + 1}
              </span>
              <h3 className="mt-4 text-base font-semibold text-strong">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Pricing */}
      <section id="pricing" className="bg-wash/60 py-20 dark:bg-ink-950/40" aria-labelledby="pricing-heading">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <SectionHeading
            kicker="Plans"
            title="A tier for every size of portfolio"
            body="Every plan carries the whole product — tiers only set how many units you run. Talk to us and we set the monthly figure with you."
          />

          {/* The Trial plan is a free banner, not a card. */}
          <p className="mx-auto mt-8 flex max-w-2xl items-center justify-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-4 py-2.5 text-center text-sm font-medium text-brand-800 dark:border-brand-900/60 dark:bg-brand-900/30 dark:text-brand-100">
            <ShieldSecurity className="h-4 w-4 shrink-0" aria-hidden="true" />
            Start free on the Trial plan — up to {PLAN_DEFS.trial.unitLimit} units, no card required.
          </p>

          <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            {PLAN_CARDS.map(({ plan, blurb, bullets }) => {
              const isGrowth = plan === 'growth';
              return (
                <article
                  key={plan}
                  className={
                    isGrowth
                      ? 'relative flex flex-col rounded-2xl border-2 border-gold-500 bg-surface p-6 shadow-float'
                      : 'flex flex-col rounded-2xl border border-line bg-surface p-6'
                  }
                >
                  {isGrowth ? (
                    <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-gold-500 px-3 py-0.5 text-xs font-semibold text-ink-950">
                      Most popular
                    </span>
                  ) : null}
                  <h3 className="text-lg font-semibold text-strong">{PLAN_DEFS[plan].label}</h3>
                  <p className="mt-1 text-sm text-muted">{blurb}</p>
                  <p className="mt-4 text-sm font-medium text-brand-700 dark:text-brand-300">{unitAllowance(plan)}</p>
                  <ul className="mt-4 flex-1 space-y-2 text-sm text-muted">
                    {bullets.map((bullet) => (
                      <li key={bullet} className="flex items-start gap-2">
                        <Tick className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" aria-hidden="true" />
                        {bullet}
                      </li>
                    ))}
                  </ul>
                  <Button asChild variant={isGrowth ? 'gold' : 'secondary'} className="mt-6 w-full">
                    <a href={contactHref}>Contact us</a>
                  </Button>
                </article>
              );
            })}

            {/* The fourth card: Custom & Enterprise. */}
            <article className="flex flex-col rounded-2xl border border-dashed border-line bg-surface/60 p-6">
              <h3 className="text-lg font-semibold text-strong">Custom &amp; Enterprise</h3>
              <p className="mt-1 text-sm text-muted">{CUSTOM_CARD.blurb}</p>
              <p className="mt-4 text-sm font-medium text-brand-700 dark:text-brand-300">Your terms</p>
              <ul className="mt-4 flex-1 space-y-2 text-sm text-muted">
                {CUSTOM_CARD.bullets.map((bullet) => (
                  <li key={bullet} className="flex items-start gap-2">
                    <Tick className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" aria-hidden="true" />
                    {bullet}
                  </li>
                ))}
              </ul>
              <Button asChild className="mt-6 w-full">
                <a href={contactHref}>Contact us</a>
              </Button>
            </article>
          </div>

          <p className="mt-6 text-center text-xs text-muted">
            Billed monthly in ETB, per unit tier. The figures are agreed at sign-up — contact us for a quote.
          </p>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto max-w-3xl px-4 py-20 sm:px-6" aria-labelledby="faq-heading">
        <SectionHeading kicker="FAQ" title="Questions landlords actually ask" />
        <div className="mt-10 divide-y divide-line rounded-2xl border border-line bg-surface">
          {FAQ_ITEMS.map((item) => (
            <details key={item.q} className="group px-5 py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium text-strong">
                {item.q}
                <span className="text-muted transition-transform group-open:rotate-90" aria-hidden="true">
                  ›
                </span>
              </summary>
              <p className="mt-2.5 text-sm leading-relaxed text-muted">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* Final CTA */}
      <section className="bg-brand-700 py-16" aria-labelledby="cta-heading">
        <div className="mx-auto max-w-4xl px-4 text-center sm:px-6">
          <h2 id="cta-heading" className="text-balance text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Start with the free trial — your first month of paperwork, handled.
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-pretty text-sm text-white/80">
            Create your organization, add up to ten units, and see charges, payments and reports working end to end.
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <Button asChild size="lg" variant="gold">
              <Link href="/register">Get started</Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="border-white/60 bg-white/10 text-white hover:bg-white/20 hover:text-white"
            >
              <Link href="/login">Sign in</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-ink-950 py-10 text-white/70">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 px-4 text-sm sm:flex-row sm:px-6">
          <div className="flex items-center gap-2.5">
            <Logo size={30} onDark />
            <span>Rentalo — property management for Ethiopian landlords.</span>
          </div>
          <nav className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2" aria-label="Footer">
            <a href="#features" className="transition-colors hover:text-white">Features</a>
            <a href="#pricing" className="transition-colors hover:text-white">Plans</a>
            <Link href="/login" className="transition-colors hover:text-white">Sign in</Link>
            <Link href="/portal/login" className="transition-colors hover:text-white">Tenant portal</Link>
            <a href={contactHref} className="transition-colors hover:text-white">Contact</a>
          </nav>
          <p className="text-xs text-white/50">© {new Date().getFullYear()} Rentalo. Built in Addis Ababa.</p>
        </div>
      </footer>
    </div>
  );
}
