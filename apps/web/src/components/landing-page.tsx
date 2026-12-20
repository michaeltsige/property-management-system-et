'use client';

/**
 * The marketing page, rebuilt from the owner's design reference (the
 * "Rentalo landing page-html.zip" artboard): a dark green masthead and hero
 * over a paper canvas, the rent-roll card as the hero exhibit, the billing
 * year as a bar strip, a hand-sketched building with unit tooltips, the tenant
 * receipt and SMS pair, three steps, a pricing segmented by portfolio size,
 * and an open FAQ. All styling lives in landing.module.css, scoped to this
 * component; the app's design system is untouched.
 *
 * Every figure on the page is grounded:
 * - plan prices and unit limits come from `PLAN_DEFS` (single source of truth);
 * - month names come from `ETHIOPIAN_MONTH_NAMES` in `@pms/calendar`;
 * - the workspace-address line reflects the subdomain model: each organization
 *   gets `slug.ROOT_DOMAIN`, the root domain of this deployment;
 * - paid plans are billed offline (the platform admin sets each subscription),
 *   so their buttons open an enquiry email rather than pretending checkout.
 * - the trial copy states what the product actually enforces: up to 10 units,
 *   no card required. The mockup's "60-day" claim is not coded in the
 *   subscription model, so it is not promised here.
 */

import Link from 'next/link';
import { useState } from 'react';

import { ETHIOPIAN_MONTH_NAMES } from '@pms/calendar';
import { PLAN_DEFS, type PlanId } from '@pms/shared';

import { displayRootDomain } from '@/lib/host';

import s from './landing.module.css';

const CONTACT_EMAIL = 'michaeltsige11@gmail.com';
const DOMAIN = displayRootDomain();

const enquiryHref = (plan: string) =>
  `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`Rentalo ${plan} plan enquiry`)}`;

/** Money is stored in ETB minor units (santim); prices render as whole birr. */
const etb = (minor: number) => `Br ${(minor / 100).toLocaleString('en-US')}`;

/** The 13 billing months, Ge'ez first per the product's calendar, English beneath. */
const MONTHS = ETHIOPIAN_MONTH_NAMES.am.map((geez, index) => ({
  geez,
  english: ETHIOPIAN_MONTH_NAMES.en[index],
}));

/** Sample figures for the year strip: 4 units at Br 37,000 billed, per the hero card. */
type MonthSample = { value: string; collected?: number; outstanding?: number; delay?: number };

const YEAR_SAMPLES: Record<number, MonthSample> = {
  0: { value: 'Br 37.0k', collected: 100 },
  1: { value: 'Br 35.5k', collected: 96, outstanding: 4, delay: 0.12 },
  2: { value: 'Br 37.0k', collected: 100, delay: 0.24 },
  3: { value: 'Br 27.5k', collected: 74, outstanding: 26, delay: 0.36 },
};

const CURRENT_MONTH_INDEX = 3; // Tahsas, matching the rent-roll exhibit.

type SampleUnit = {
  label: string;
  name: string;
  amount: string;
  tip: string;
  state?: 'v' | 'n' | 't';
  flex?: number;
};

const FLOORS: { name: string; note: string; units: SampleUnit[] }[] = [
  {
    name: 'Floor 3',
    note: '3 of 4 let',
    units: [
      { label: 'P-31', name: 'Hanna Mulat', amount: 'Br 9,000', tip: 'Lease ends Sene 2020 · rent paid', flex: 1.1 },
      { label: 'P-32', name: 'Vacant', amount: 'Asking Br 9,500', tip: 'Listed for new tenants', state: 'v' },
      { label: 'P-33', name: 'Samuel Bekele', amount: 'Br 10,500', tip: 'Lease ends Meskerem 2020 · rent paid', flex: 1.3 },
      { label: 'P-34', name: 'Meron Alemu', amount: 'Br 8,500', tip: 'Notice given · leaves end of Tir', state: 'n', flex: 0.9 },
    ],
  },
  {
    name: 'Floor 2',
    note: '3 of 4 let',
    units: [
      { label: 'P-21', name: 'Tigist Worku', amount: 'Br 8,000', tip: 'Lease ends Hamle 2020 · rent paid' },
      { label: 'P-22', name: 'Abel Kebede', amount: 'Br 8,500', tip: 'Lease ends Ginbot 2020 · rent paid' },
      { label: 'P-23', name: 'Being cleaned', amount: 'Ready soon', tip: 'Turnover · cleaning and repairs', state: 't' },
      { label: 'P-24', name: 'Rahel Desta', amount: 'Br 9,000', tip: 'Lease ends Tikimt 2020 · rent due', flex: 1.1 },
    ],
  },
  {
    name: 'Floor 1',
    note: '3 of 4 let',
    units: [
      { label: 'P-11', name: 'Mulugeta Assefa', amount: 'Br 7,500', tip: 'Lease ends Nehase 2020 · rent paid', flex: 1.2 },
      { label: 'P-12', name: 'Selam Tadesse', amount: 'Br 7,500', tip: 'Lease ends Hidar 2020 · rent paid' },
      { label: 'P-13', name: 'Vacant', amount: 'Asking Br 7,800', tip: 'Listed for new tenants', state: 'v' },
      { label: 'P-14', name: 'Biruk Haile', amount: 'Br 8,000', tip: 'Lease ends Yekatit 2020 · rent paid' },
    ],
  },
];

/** The five feature cards. Icons: Phosphor Icons (MIT), duotone weight, from the artboard. */
const FEATURES: { icon: React.ReactNode; title: string; body: string }[] = [
  {
    icon: (
      <svg width="28" height="28" aria-hidden="true" viewBox="0 0 256 256" fill="currentColor">
        <path
          d="M136,32V216H40V85.35a8,8,0,0,1,3.56-6.66l80-53.33A8,8,0,0,1,136,32Z"
          opacity="0.2"
        />
        <path d="M240,208H224V96a16,16,0,0,0-16-16H144V32a16,16,0,0,0-24.88-13.32L39.12,72A16,16,0,0,0,32,85.34V208H16a8,8,0,0,0,0,16H240a8,8,0,0,0,0-16ZM208,96V208H144V96ZM48,85.34,128,32V208H48ZM112,112v16a8,8,0,0,1-16,0V112a8,8,0,1,1,16,0Zm-32,0v16a8,8,0,0,1-16,0V112a8,8,0,1,1,16,0Zm0,56v16a8,8,0,0,1-16,0V168a8,8,0,1,1,16,0Zm32,0v16a8,8,0,0,1-16,0V168a8,8,0,1,1,16,0Z" />
      </svg>
    ),
    title: 'Properties, floors and units',
    body: 'Every building laid out floor by floor, with each unit marked occupied, vacant, on notice or in turnover.',
  },
  {
    icon: (
      <svg width="28" height="28" aria-hidden="true" viewBox="0 0 256 256" fill="currentColor">
        <path
          d="M216,48H40a8,8,0,0,0-8,8V200a8,8,0,0,0,8,8H216a8,8,0,0,0,8-8V56A8,8,0,0,0,216,48ZM96,144a24,24,0,1,1,24-24A24,24,0,0,1,96,144Z"
          opacity="0.2"
        />
        <path d="M200,112a8,8,0,0,1-8,8H152a8,8,0,0,1,0-16h40A8,8,0,0,1,200,112Zm-8,24H152a8,8,0,0,0,0,16h40a8,8,0,0,0,0-16Zm40-80V200a16,16,0,0,1-16,16H40a16,16,0,0,1-16-16V56A16,16,0,0,1,40,40H216A16,16,0,0,1,232,56ZM216,200V56H40V200H216Zm-80.26-34a8,8,0,1,1-15.5,4c-2.63-10.26-13.06-18-24.25-18s-21.61,7.74-24.25,18a8,8,0,1,1-15.5-4,39.84,39.84,0,0,1,17.19-23.34,32,32,0,1,1,45.12,0A39.76,39.76,0,0,1,135.75,166ZM96,136a16,16,0,1,0-16-16A16,16,0,0,0,96,136Z" />
      </svg>
    ),
    title: 'Tenants and leases',
    body: 'Kebele and Fayda ID on file, lease terms, co-tenants and renewals in one record.',
  },
  {
    icon: (
      <svg width="28" height="28" aria-hidden="true" viewBox="0 0 256 256" fill="currentColor">
        <path
          d="M224,56V208l-32-16-32,16-32-16L96,208,64,192,32,208V56a8,8,0,0,1,8-8H216A8,8,0,0,1,224,56Z"
          opacity="0.2"
        />
        <path d="M72,104a8,8,0,0,1,8-8h96a8,8,0,0,1,0,16H80A8,8,0,0,1,72,104Zm8,40h96a8,8,0,0,0,0-16H80a8,8,0,0,0,0,16ZM232,56V208a8,8,0,0,1-11.58,7.15L192,200.94l-28.42,14.21a8,8,0,0,1-7.16,0L128,200.94,99.58,215.15a8,8,0,0,1-7.16,0L64,200.94,35.58,215.15A8,8,0,0,1,24,208V56A16,16,0,0,1,40,40H216A16,16,0,0,1,232,56Zm-16,0H40V195.06l20.42-10.22a8,8,0,0,1,7.16,0L96,199.06l28.42-14.22a8,8,0,0,1,7.16,0L160,199.06l28.42-14.22a8,8,0,0,1,7.16,0L216,195.06Z" />
      </svg>
    ),
    title: 'Charges and arrears',
    body: 'Rent, utilities, service charges and late fees generated for the month, with arrears aged per tenant.',
  },
  {
    icon: (
      <svg width="28" height="28" aria-hidden="true" viewBox="0 0 256 256" fill="currentColor">
        <path
          d="M16,152H48v56H16a8,8,0,0,1-8-8V160A8,8,0,0,1,16,152ZM204,56a28,28,0,0,0-12,2.71h0A28,28,0,1,0,176,85.29h0A28,28,0,1,0,204,56Z"
          opacity="0.2"
        />
        <path d="M230.33,141.06a24.43,24.43,0,0,0-21.24-4.23l-41.84,9.62A28,28,0,0,0,140,112H89.94a31.82,31.82,0,0,0-22.63,9.37L44.69,144H16A16,16,0,0,0,0,160v40a16,16,0,0,0,16,16H120a7.93,7.93,0,0,0,1.94-.24l64-16a6.94,6.94,0,0,0,1.19-.4L226,182.82l.44-.2a24.6,24.6,0,0,0,3.93-41.56ZM16,160H40v40H16Zm203.43,8.21-38,16.18L119,200H56V155.31l22.63-22.62A15.86,15.86,0,0,1,89.94,128H140a12,12,0,0,1,0,24H112a8,8,0,0,0,0,16h32a8.32,8.32,0,0,0,1.79-.2l67-15.41.31-.08a8.6,8.6,0,0,1,6.3,15.9ZM164,96a36,36,0,0,0,5.9-.48,36,36,0,1,0,28.22-47A36,36,0,1,0,164,96Zm60-12a20,20,0,1,1-20-20A20,20,0,0,1,224,84ZM164,40a20,20,0,0,1,19.25,14.61,36,36,0,0,0-15,24.93A20.42,20.42,0,0,1,164,80a20,20,0,0,1,0-40Z" />
      </svg>
    ),
    title: 'Payments',
    body: 'Record cash and bank transfers, or take online checkout. Each payment reaches the ledger and the tenant receipt.',
  },
  {
    icon: (
      <svg width="28" height="28" aria-hidden="true" viewBox="0 0 256 256" fill="currentColor">
        <path
          d="M224,96a64,64,0,0,1-94.94,56L73,217A24,24,0,0,1,39,183L104,126.94a64,64,0,0,1,80-90.29L144,80l5.66,26.34L176,112l43.35-40A63.8,63.8,0,0,1,224,96Z"
          opacity="0.2"
        />
        <path d="M226.76,69a8,8,0,0,0-12.84-2.88l-40.3,37.19-17.23-3.7-3.7-17.23,37.19-40.3A8,8,0,0,0,187,29.24,72,72,0,0,0,88,96,72.34,72.34,0,0,0,94,124.94L33.79,177c-.15.12-.29.26-.43.39a32,32,0,0,0,45.26,45.26c.13-.13.27-.28.39-.42L131.06,162A72,72,0,0,0,232,96,71.56,71.56,0,0,0,226.76,69ZM160,152a56.14,56.14,0,0,1-27.07-7,8,8,0,0,0-9.92,1.77L67.11,211.51a16,16,0,0,1-22.62-22.62L109.18,133a8,8,0,0,0,1.77-9.93,56,56,0,0,1,58.36-82.31l-31.2,33.81a8,8,0,0,0-1.94,7.1L141.83,108a8,8,0,0,0,6.14,6.14l26.35,5.66a8,8,0,0,0,7.1-1.94l33.81-31.2A56.06,56.06,0,0,1,160,152Z" />
      </svg>
    ),
    title: 'Maintenance',
    body: 'Work orders with photos and priorities, vendor rate cards, and a record from request to completion.',
  },
];

const PLANS: PlanId[] = ['trial', 'starter', 'growth', 'scale'];

const PLAN_COPY: Record<PlanId, { about: string; includes: string[]; extra?: string[] }> = {
  trial: {
    about: 'Try Rentalo with your own tenants.',
    includes: [
      'Properties, floors and units',
      'Tenants and leases',
      'Charges, payments and receipts',
      'Tenant portal with OTP login',
    ],
  },
  starter: {
    about: 'For small landlords and single buildings.',
    includes: ['Properties, floors and units', 'Tenants and leases', 'Charges, payments and receipts', 'Tenant portal with OTP login'],
    extra: ['Room for up to 50 units'],
  },
  growth: {
    about: 'For growing portfolios that need reports and SMS.',
    includes: ['Room for up to 200 units'],
    extra: [
      'Collections, arrears and occupancy reports',
      'Rent reminders and notices by SMS',
      'Owner, manager and accountant roles',
    ],
  },
  scale: {
    about: 'For property companies managing at volume.',
    includes: ['Room for unlimited units'],
    extra: ['CSV import of your whole portfolio', 'Priority support'],
  },
};

export function LandingPage() {
  const [sizeBand, setSizeBand] = useState(0);

  return (
    <div className={s.page}>
      {/* Masthead ------------------------------------------------------------- */}
      <header className={s.dark}>
        <div className={`${s.w} ${s.nav}`}>
          <Link href="/" className={s.serif} style={{ fontSize: 24, textDecoration: 'none', color: '#FAFAF6' }}>
            Rentalo
          </Link>
          <nav aria-label="Sections">
            <a href="#features" className={s.lnk}>
              Features
            </a>
            <a href="#plans" className={s.lnk}>
              Pricing
            </a>
            <a href="#faq" className={s.lnk}>
              FAQ
            </a>
          </nav>
          <div className={s.r}>
            <Link href="/login" className={s.lnk}>
              Sign in
            </Link>
            <Link href="/register" className={`${s.btn} ${s.navBtn}`}>
              Start free trial
            </Link>
          </div>
        </div>
      </header>

      {/* Hero and the rent roll ------------------------------------------------ */}
      <section className={s.dark}>
        <div className={`${s.w} ${s.hero}`}>
          <div>
            <h1 className={s.serif}>Property management that keeps Ethiopian time.</h1>
            <p className={s.s}>
              Rentalo bills rent by Ethiopian month, generates receipts for your tenants and reports for
              you, and sends rent reminders by SMS in their own language.
            </p>
            <Link href="/register" className={s.btn}>
              Start the free trial
            </Link>
            <p style={{ fontSize: 14, marginTop: 16, color: '#C9D8D0' }}>
              Free trial: up to 10 units, no card required.
            </p>
            <p style={{ fontSize: 14, color: '#C9D8D0' }}>
              Your organization gets its own address on this site, like <strong>bole.{DOMAIN}</strong>.
            </p>
          </div>
          <div className={s.roll} aria-label="A sample rent roll for one building">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span style={{ fontSize: 14, color: 'var(--mute)' }}>Bole Walk-up · rent roll</span>
              <span style={{ fontSize: 14, color: 'var(--mute)' }}>4 units</span>
            </div>
            <div className={s.serif} style={{ fontSize: 30, marginTop: 4 }}>
              {MONTHS[3].english} 2019
            </div>
            <div className={s.eth} style={{ fontSize: 16, color: 'var(--mute)', marginBottom: 8 }}>
              {MONTHS[3].geez} 2019
            </div>
            <div className={s.row}>
              <div>
                Unit A-102<small>Almaz Bekele</small>
              </div>
              <div>Br 8,500</div>
              <div className={s.ok}>Paid</div>
            </div>
            <div className={s.row}>
              <div>
                Unit A-204<small>Dawit Haile</small>
              </div>
              <div>Br 12,000</div>
              <div className={s.ok}>Paid</div>
            </div>
            <div className={s.row}>
              <div>
                Unit B-02<small>Sara Tesfaye</small>
              </div>
              <div>Br 9,500</div>
              <div className={s.due}>Due</div>
            </div>
            <div className={s.row} style={{ borderBottom: 0 }}>
              <div>
                Unit B-11<small>Yonas Girma</small>
              </div>
              <div>Br 7,000</div>
              <div className={s.ok}>Paid</div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
              <span style={{ color: 'var(--mute)' }}>Collected this month</span>
              <b style={{ fontSize: 20 }}>
                Br 27,500{' '}
                <span style={{ fontSize: 14, fontWeight: 400, color: 'var(--mute)' }}>of Br 37,000</span>
              </b>
            </div>
            <div className={s.meter}>
              <i />
            </div>
          </div>
        </div>
      </section>

      {/* The billing year ------------------------------------------------------ */}
      <section className={s.sec} id="year">
        <div className={s.w}>
          <h2 className={s.serif}>See every month rent at a glance.</h2>
          <p className={s.lede}>
            Each month shows what was collected and what is still outstanding, dated in the Ethiopian
            month it was billed.
          </p>
          <div className={s.year}>
            <div className={s.cal} role="img" aria-label="A sample billing year: twelve months of collections plus Pagume">
              {MONTHS.map((month, index) => {
                const sample = YEAR_SAMPLES[index];
                const isCurrent = index === CURRENT_MONTH_INDEX;
                return (
                  <div
                    key={month.english}
                    className={`${s.m} ${isCurrent ? s.now : ''} ${index === 12 ? s.pg : ''}`}
                  >
                    <span className={`${s.g} ${s.eth}`}>{month.geez}</span>
                    <span className={s.l}>{month.english}</span>
                    {index === 12 ? (
                      <span className={s.l}>5-6 days</span>
                    ) : sample ? (
                      <>
                        <span className={s.v}>{sample.value}</span>
                        <div className={s.bar}>
                          {sample.outstanding ? (
                            <i
                              className={s.o}
                              style={{ height: `${sample.outstanding}%`, animationDelay: `${sample.delay ?? 0}s` }}
                            />
                          ) : null}
                          <i
                            className={s.c}
                            style={{ height: `${sample.collected}%`, animationDelay: `${sample.delay ?? 0}s` }}
                          />
                        </div>
                      </>
                    ) : (
                      <>
                        <span className={s.v} style={{ color: 'var(--mute)' }}>
                          Upcoming
                        </span>
                        <div className={`${s.bar} ${s.f}`} />
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <div className={s.note}>
            <span>
              Sample portfolio of four units, Br 37,000 billed each month. Green: collected. Red hatch:
              still outstanding. Green outline: the current month.
            </span>
          </div>
        </div>
      </section>

      {/* Features: the building, then the list ---------------------------------- */}
      <section className={s.sec} id="features" style={{ paddingTop: 0, position: 'relative' }}>
        <div className={s.w} style={{ position: 'relative' }}>
          <h2 className={s.serif}>From the first vacant unit to the last receipt of the month.</h2>
          {/* Hand-drawn strokes from the reference artboard, circling the exhibits. */}
          <svg
            className={s.sketch}
            aria-hidden="true"
            width="1167"
            height="417"
            viewBox="0 0 1167 417"
            preserveAspectRatio="none"
            style={{ left: 78, top: 758, width: 1167, height: 417, strokeWidth: 2 }}
          >
            <path
              vectorEffect="non-scaling-stroke"
              d="M3 21 C3 96.8 7.4 172.2 9 248 C9.5 271.3 9.6 294.7 10 318 C10.3 336.5 7.4 360.4 21.5 375.8 C32.4 387.5 64.3 396.6 79 401 C119.7 413 161 411.5 203 414 C244.9 416.5 287 417 329 417 C376.5 417 423.1 416.8 470 408 C492.4 403.8 513.4 395.2 536 392 C582.5 385.4 630.9 391.6 677.8 390 C699.9 389.2 721.7 384.3 744 386 C764.9 387.6 786.9 395.9 807.8 395.8 C817.7 395.7 827.6 389.3 837 387 C846.2 384.8 871.3 382.4 880 382 C906.7 380.8 929.9 384.5 956 389 C968 391.1 982.8 397 995 396 C1003.3 395.3 1010.8 390.7 1019 389 C1033.4 386.1 1061.5 383.7 1074 384 C1099.7 384.5 1124 393.2 1149 397 C1146.6 372.7 1142.6 348.5 1144 324 C1144.8 309.5 1152.8 300.3 1155 286 C1157.5 269.8 1156.9 253.2 1159 237 C1161.2 220 1165.4 202.8 1167 186 C1169.2 163.5 1164 139.4 1163 117 C1162.4 103.3 1166.2 86.5 1163 73 C1160.4 62 1153 50.8 1149 40 C1145.4 30.3 1143.2 20.4 1139 11 C1120.4 11 1100.8 13.4 1082 12 C1074.2 11.4 1066.8 9 1059 9 C1032.3 9.1 1005.7 14.9 979 16 C966.4 16.5 954.7 12.6 942 13 C918.5 13.7 895.6 18 872 16 C855.6 14.6 841.1 7.7 825.3 5.3 C790.6 -0.1 753.8 6.2 719 4 C694 2.4 672.6 -0.6 647 0 C618.8 0.7 591 3.7 563 7 C552.3 8.3 540 12.4 529.3 13.5 C528.3 13.6 532.1 13.9 532 13 C532 12.7 524.7 13 521 13 C517 13 513.2 13.2 509 13 C486 11.7 463.2 7.5 440 9 C416.7 10.5 393.2 18.5 370 19 C350.1 19.5 330.1 14.7 310 15 C248.5 15.8 188.6 19.3 127 14 C109 12.4 86.7 6.1 69 7.3 C57.5 8 47.6 16.8 36.8 19.8 C22.3 23.6 12.3 19.4 0 29"
            />
          </svg>
          <svg
            className={s.sketch}
            aria-hidden="true"
            width="337"
            height="94"
            viewBox="0 0 337 94"
            preserveAspectRatio="none"
            style={{ left: 148, top: 1029, width: 337, height: 94, strokeWidth: 2 }}
          >
            <path
              vectorEffect="non-scaling-stroke"
              d="M0 13 C40.7 9.6 81.1 2.5 122 1 C151.3 -0.1 180.7 1.7 210 1 C249.6 0 286.7 0 325 9 C327.1 29.6 337 48.5 337 69 C300.1 81.3 258.4 79.2 220 85 C192.2 89.2 165.6 96.6 137.3 93.8 C122.5 92.3 110.9 86.3 97 82 C70.3 73.8 42.5 66.1 15 63 C9.8 47.8 4.9 30.9 3 15"
            />
          </svg>
          <div className={s.feat}>
            <div>
              <div className={s.elev}>
                <div className={s.bh}>
                  <h3 className={s.serif}>Bole Properties</h3>
                  <span>9 of 12 units occupied</span>
                </div>
                <div className={s.occ}>
                  <i />
                </div>
                <div className={s.scene}>
                  <div className={s.bld}>
                    <div className={s.tank} />
                    <div className={s.roof} />
                    {FLOORS.map((floor) => (
                      <div key={floor.name} className={s.fl}>
                        <b>
                          {floor.name}
                          <small>{floor.note}</small>
                        </b>
                        <div className={s.us}>
                          {floor.units.map((unit) => (
                            <div
                              key={unit.label}
                              tabIndex={0}
                              className={`${s.u} ${unit.state === 'v' ? s.v : ''} ${
                                unit.state === 'n' ? s.n : ''
                              } ${unit.state === 't' ? s.t : ''}`}
                              style={unit.flex ? { flex: unit.flex } : undefined}
                            >
                              <i className={s.wn} />
                              <b>{unit.label}</b>
                              <span>{unit.name}</span>
                              <em>{unit.amount}</em>
                              <div className={s.tip}>{unit.tip}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                    <div className={s.gr}>
                      <i />
                    </div>
                    <div className={s.gl} />
                  </div>
                </div>
                <p className={s.leg}>
                  <span>
                    <i /> Occupied, 8
                  </span>
                  <span>
                    <i className={s.n} /> On notice, 1
                  </span>
                  <span>
                    <i className={s.v} /> Vacant, 2
                  </span>
                  <span>
                    <i className={s.t} /> Turnover, 1
                  </span>
                </p>
                <p className={s.leg} style={{ marginTop: 8 }}>
                  Sample building. Hover or tap a unit for lease details.
                </p>
              </div>
            </div>
            <div className={s.flList}>
              {FEATURES.map((feature) => (
                <div key={feature.title} className={s.fc}>
                  <span className={s.ft}>{feature.icon}</span>
                  <div>
                    <h3>{feature.title}</h3>
                    <p>{feature.body}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* What the tenant receives ----------------------------------------------- */}
      <section className={s.sec} style={{ paddingTop: 0 }}>
        <div className={s.w}>
          <div className={s.tenant} style={{ marginTop: 0 }}>
            <svg
              className={s.sketch}
              aria-hidden="true"
              width="624"
              height="381"
              viewBox="0 0 624 381"
              preserveAspectRatio="none"
              style={{ left: -9, top: 93, width: 624, height: 381, strokeWidth: 2 }}
            >
              <path
                vectorEffect="non-scaling-stroke"
                d="M9.5 26.4 C2.8 53.5 0 82.1 0 110.5 C0 131.4 1.5 152.2 4 172.3 C10.3 223.1 20.4 274.9 36.6 323.6 C38.9 330.5 43.8 352.4 53.2 357.8 C54.5 358.5 57.3 358.7 60 358.7 C61.9 358.7 63.8 358.6 65 358.6 C65.6 358.6 66.1 358.6 66.4 358.6 C76.9 360.1 88.3 361.7 98.8 363.9 C107.7 365.8 116.2 369.7 125.1 371.8 C138.3 374.9 152.7 377.4 166.2 378.8 C180 380.2 194 380.8 208 380.8 C250.7 380.8 294.2 375.1 335.3 367.4 C352.9 364.1 370.1 358.6 387.8 356 C407.3 353.2 426.4 351.4 445.9 351.4 C450.2 351.4 454.5 351.5 458.8 351.6 C467.3 352 476.1 352.9 484.7 352.9 C487.8 352.9 490.8 352.8 493.8 352.5 C519.9 349.9 554.2 339.9 577.9 328 C590 321.9 606.8 315.9 615.6 305.2 C623.6 295.4 624.4 283.9 624.4 272.1 C624.4 269.1 624.3 266.1 624.3 263.2 C624.3 245.9 621.3 228.8 618 211.9 C617.2 208.1 612.6 184 610.9 179.3 C604.3 160.4 580.7 151.9 566.3 140.1 C551.8 128.2 539.7 113.6 526 100.7 C520 95.1 513.8 90.6 508.5 84.1 C500.1 73.8 494.4 62.2 483.1 54.3 C467.8 43.7 452.1 32.1 434.9 24.5 C384.2 2.2 326.5 0 272 0 C211.5 0 150.2 5.6 90.7 15.8 C77 18.1 62.5 20.9 48.6 21.9 C48.1 21.9 47.5 22 47 22 C45.7 22 44.3 21.9 43 21.9 C41.6 21.9 40.2 22 38.8 22.3 C35 23.3 31.3 25.8 27.6 27.2"
              />
            </svg>
            <svg
              className={s.sketch}
              aria-hidden="true"
              width="629"
              height="630"
              viewBox="0 0 629 630"
              preserveAspectRatio="none"
              style={{ left: 593, top: 92, width: 629, height: 630, strokeWidth: 4 }}
            >
              <path
                vectorEffect="non-scaling-stroke"
                d="M13 21 C13 83 6.1 145 3 207 C0.7 252.3 5 297 7 342 C10.3 415.7 9.6 476.8 20 551 C20 551.7 20 552.3 20 553 C20 553.7 20 554.3 20 555 C20 556.3 20 557.7 20 559 C23.7 556 27.3 553 31 550 C30.3 550 29.7 550 29 550 C28 547.3 27 544.7 26 542 C25.6 541.2 24.4 538.8 24 538 C22.7 537 21.3 536 20 535 C19.3 535 18.7 535 18 535 C19.3 541.6 20.9 548.2 22 555 C22.5 554.9 22.9 558.5 24 559 C32.5 563 47.3 553.7 59 551 C41.2 538.7 26.9 526.5 7 518 C5.3 516.7 3.7 515.3 2 514 C1.3 514 0.7 514 0 514 C0 517.3 0 520.7 0 524 C38.7 532.4 75.7 544.2 115 551 C153.2 557.6 191 564.8 229 572 C269.9 579.8 312.4 586.4 352 600 C425.8 625.3 426.1 639.3 521 620 C531 618 591.4 612.1 599 603.8 C608.9 592.9 607.7 575.5 610 561 C615.7 524.1 615.1 482.8 618 445 C622.4 388.6 633.5 328.1 629 271.8 C627.1 247.6 619.5 223.9 616 200 C612.4 174.8 614.6 147.9 608.5 123 C606.8 116.3 601.9 109.8 601 103 C597.5 77.7 617.2 54.2 618 28 C578 4.9 535.3 1.9 489 0 C454 -1.4 418 6.2 383 8 C310.6 11.8 237.5 7.2 165 10 C133.4 11.2 101.4 10 69.8 10 C62.4 10 44.1 6.6 37 10 C30.6 13.1 21.3 26.1 16 30"
              />
            </svg>
            <div>
              <h2 className={s.serif} style={{ fontSize: 34 }}>
                What your tenant receives
              </h2>
              <p className={s.lede}>
                A dated receipt for every payment, and an SMS when rent arrives or runs late, in the
                tenant own language. Tenants enroll on the portal with just their phone.
              </p>
              <div className={s.smsw}>
                <small>Rentalo · Text message</small>
                <div className={s.sms} lang="am">
                  ሰላም ሳራ፣ የ{MONTHS[3].geez} ወር ኪራይዎ 9,000 ብር ደርሶናል። እናመሰግናለን!
                </div>
                <div className={s.tm}>Today, 9:41</div>
              </div>
            </div>
            <div className={s.rcpt}>
              <div className={s.rh}>
                <span className={`${s.lg} ${s.serif}`}>
                  <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
                    <path d="M3 12L13 4l10 8" fill="none" stroke="#E9B63A" strokeWidth="2.5" />
                    <path d="M6 12v9h14v-9" fill="none" stroke="#FAFAF6" strokeWidth="2.5" />
                  </svg>
                  Rentalo
                </span>
                <small>Receipt R-2019-1204</small>
              </div>
              <div className={s.rb}>
                <div className={s.r}>
                  <span>Tenant</span>
                  <span>Almaz Bekele</span>
                </div>
                <div className={s.r}>
                  <span>Unit</span>
                  <span>A-102, Bole Walk-up</span>
                </div>
                <div className={s.r}>
                  <span>Billed month</span>
                  <span>
                    {MONTHS[3].english} 2019 · {MONTHS[3].geez}
                  </span>
                </div>
                <div className={s.r}>
                  <span>Method</span>
                  <span>Bank transfer</span>
                </div>
                <div className={`${s.r} ${s.tot}`}>
                  <span>Paid</span>
                  <span>Br 8,500</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Steps ------------------------------------------------------------------- */}
      <section className={`${s.sec} ${s.dark}`}>
        <div className={s.w}>
          <h2 className={s.serif} style={{ color: '#FAFAF6' }}>
            From sign-up to first rent collected
          </h2>
          <div className={s.steps}>
            <div>
              <b>Step 1</b>
              <h3>Create your organization</h3>
              <p>
                It gets its own address on this site. Invite your manager or accountant, then set your
                billing calendar and due day.
              </p>
            </div>
            <div>
              <b>Step 2</b>
              <h3>Add your portfolio</h3>
              <p>Enter properties, floors and units, or import a CSV on the Scale plan.</p>
            </div>
            <div>
              <b>Step 3</b>
              <h3>Run the month</h3>
              <p>Generate charges in one click and record payments as they arrive.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Pricing ------------------------------------------------------------------- */}
      <section className={s.sec} id="plans">
        <div className={s.w}>
          <h2 className={s.serif}>Priced by the number of units you manage.</h2>
          <p className={s.lede}>
            Billed monthly in ETB. Upgrade whenever your portfolio grows, and your data stays.
          </p>

          <fieldset className={s.seg}>
            <legend>How many units do you manage?</legend>
            <div className={s.sg}>
              {['Up to 10', '11 to 50', '51 to 200', 'More than 200'].map((label, index) => (
                <label key={label} htmlFor={`size-${index}`}>
                  <input
                    type="radio"
                    name="size"
                    id={`size-${index}`}
                    checked={sizeBand === index}
                    onChange={() => setSizeBand(index)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>

          <div className={s.pgrid}>
            {PLANS.map((planId, index) => {
              const def = PLAN_DEFS[planId];
              const copy = PLAN_COPY[planId];
              const isGrowth = planId === 'growth';
              const isTrial = planId === 'trial';
              const bestFit = sizeBand === index;
              const unitLabel = def.unitLimit === null ? 'Unlimited units' : `Up to ${def.unitLimit} units`;
              return (
                <div
                  key={planId}
                  className={`${s.pc} ${isGrowth ? s.p3 : ''} ${bestFit ? s.bestFit : ''}`}
                >
                  {isGrowth ? <span className={s.pop}>Recommended</span> : null}
                  {bestFit ? <span className={s.fit}>Fits your portfolio</span> : null}
                  <h3 className={s.serif}>{def.label}</h3>
                  <p className={s.au}>{copy.about}</p>
                  <p className={s.pp}>
                    {isTrial ? (
                      <>
                        <b className={s.serif}>Free</b>
                        <span>then choose a plan</span>
                      </>
                    ) : (
                      <>
                        <b className={s.serif}>{etb(def.suggestedMonthlyMinor)}</b>
                        <span>/ month</span>
                      </>
                    )}
                  </p>
                  <span className={s.cap}>{unitLabel}</span>
                  {isTrial ? (
                    <Link href="/register" className={s.pb}>
                      Start the free trial
                    </Link>
                  ) : (
                    <a href={enquiryHref(def.label)} className={s.pb}>
                      Ask about {def.label}
                    </a>
                  )}
                  <p className={s.inc}>Includes</p>
                  <ul>
                    {(copy.extra ?? copy.includes).map((item) => (
                      <li key={item}>
                        <svg className={s.ck} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                          <path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="currentColor" strokeWidth="2" />
                        </svg>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>

          <div className={s.cust}>
            <div>
              <h3 className={s.serif}>Custom and Enterprise</h3>
              <p>
                Hands-on migration of your records, tailored invoicing and billing cycle, integrations
                and a service-level agreement.
              </p>
            </div>
            <a href={enquiryHref('Custom')} className={s.pb} style={{ margin: 0, whiteSpace: 'nowrap' }}>
              Ask for a quote
            </a>
          </div>
        </div>
      </section>

      {/* FAQ ------------------------------------------------------------------------ */}
      <section className={s.sec} id="faq" style={{ paddingTop: 0 }}>
        <div className={s.w}>
          <h2 className={s.serif}>Questions</h2>
          <div className={s.faq}>
            <details open>
              <summary>Can I try it first?</summary>
              <p>
                Yes. The free Trial covers up to 10 units. Your data stays when you upgrade, so you
                carry on without re-entering anything.
              </p>
            </details>
            <details>
              <summary>Do we get our own web address?</summary>
              <p>
                Yes. Every organization gets a workspace at its own address on this site, like
                bole.{DOMAIN}, with its own staff sign-in and tenant portal.
              </p>
            </details>
            <details>
              <summary>Can my tenants pay online?</summary>
              <p>
                Yes. The tenant portal offers online checkout through the payment providers your
                organization configures. Cash and bank transfers can be recorded from day one.
              </p>
            </details>
            <details>
              <summary>Can I bring my records over?</summary>
              <p>
                The Scale plan imports properties, floors and units from a CSV. The Custom plan adds
                hands-on migration of your whole portfolio.
              </p>
            </details>
            <details>
              <summary>How is tenant ID data protected?</summary>
              <p>
                Kebele and Fayda ID numbers are encrypted at rest in our database, appear only to your
                organization staff, and scheduled backups keep copies safe.
              </p>
            </details>
            <details>
              <summary>What happens to my data?</summary>
              <p>
                It lives in the system database with scheduled backups, and you can export your
                properties, tenants, charges and payments at any time.
              </p>
            </details>
          </div>
        </div>
      </section>

      {/* CTA ------------------------------------------------------------------------ */}
      <section className={s.cta}>
        <div className={s.w}>
          <h2 className={s.serif}>Start the free trial and see the ledger for yourself.</h2>
          <p style={{ margin: '16px 0 32px', maxWidth: 560, color: '#E1EEE8' }}>
            Add up to ten units, generate charges, record payments and print receipts during your
            trial.
          </p>
          <Link href="/register" className={s.btn}>
            Start the free trial
          </Link>
        </div>
      </section>

      {/* Footer ------------------------------------------------------------------------ */}
      <footer className={`${s.dark} ${s.foot}`}>
        <div className={s.w}>
          <div>
            <span className={s.serif} style={{ fontSize: 22, color: '#FAFAF6' }}>
              Rentalo
            </span>
            <p style={{ marginTop: 6 }}>Built in Addis Ababa.</p>
          </div>
          <div>
            <Link href="/login" className={s.lnk}>
              Staff sign in
            </Link>
            <br />
            <Link href="/portal/login" className={s.lnk}>
              Tenant portal
            </Link>
          </div>
          <div>
            <a href={`mailto:${CONTACT_EMAIL}`} className={s.lnk}>
              {CONTACT_EMAIL}
            </a>
          </div>
          <div>© 2026 Rentalo</div>
        </div>
      </footer>
    </div>
  );
}
