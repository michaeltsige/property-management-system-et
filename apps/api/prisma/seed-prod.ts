/**
 * Production bootstrap seed — the accounts and tenants the operator needs on day one.
 *
 * Run AFTER the demo seed (they chain in one command, see deploy/README.md §3a):
 *   tsx prisma/seed.ts && tsx prisma/seed-prod.ts
 *
 * What it creates (owner decision, 2026-12-13 — "option C"):
 *  - The operator's OWN organization ("Rentalo HQ" by default), kept strictly
 *    separate from the demo organization. Both platform administrators are
 *    owner_admin members of it, so the operator experiences the product exactly
 *    like a customer: sign-in lands in the organization app with the Platform
 *    group in the nav rail, while the demo organization stays the reusable
 *    demo tenant. One organization = one customer = one subscription; an
 *    account belongs to one organization.
 *  - Platform administrator accounts (create-if-missing; the flag is ensured on
 *    every run). Org-less operators still work — the platform-only session
 *    (org: null) remains the built-in fallback for an operator without a
 *    membership, and is untouched here.
 *  - An internal Growth subscription for the operator organization: real plan
 *    and unit cap, no price (it is not billed, so the console MRR stays honest).
 *  - Rewires the demo organization's owner and first tenant (plus her portal
 *    user) to the SMSEthiopia-whitelisted handset, so the production OTP flow
 *    can be tested end to end with one phone.
 *  - A Growth subscription row for the demo organization, so the platform
 *    console shows a realistic billing state.
 *
 * Environment:
 *   SEED_PLATFORM_ADMIN_EMAILS   comma-separated (fallback: PLATFORM_ADMIN_EMAILS,
 *                                final fallback: the two operator addresses)
 *   SEED_PLATFORM_ADMIN_PASSWORD optional single password for every new admin
 *   SEED_OWNER_ORG_NAME           operator organization name (default "Rentalo HQ")
 *   SEED_OWNER_ORG_SLUG           operator organization slug (default: derived)
 *   SEED_DEMO_PHONE              the real phone to wire the demo data to
 *
 * Safe to re-run: existing accounts, their passwords and the operator
 * organization are never re-written (only the platform flag is ensured and
 * missing memberships are attached); passwords are printed exactly once, at
 * creation.
 */

import { PrismaClient } from '@prisma/client';
import { randomBytes } from 'node:crypto';

import { DEFAULT_ORG_SETTINGS, PLAN_DEFS } from '@pms/shared';

import { hashPassword } from '../src/lib/crypto.js';

const prisma = new PrismaClient();

const DEFAULT_ADMIN_EMAILS = ['michaeltsige11@gmail.com', 'michaeltsige1@gmail.com'];
const DEFAULT_DEMO_PHONE = '+251900644465'; // the SMSEthiopia-whitelisted handset

const DEMO_SLUG = 'bole-demo';
const DEMO_OWNER_EMAIL = 'owner@demo.test';
const DEMO_TENANT_NAME = 'Almaz Bekele (demo)';

function parseAdminEmails(): string[] {
  const raw =
    process.env.SEED_PLATFORM_ADMIN_EMAILS ??
    process.env.PLATFORM_ADMIN_EMAILS ??
    DEFAULT_ADMIN_EMAILS.join(',');
  const emails = raw
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email.includes('@'));
  if (emails.length === 0) {
    console.warn('SEED_PLATFORM_ADMIN_EMAILS parsed to an empty list — falling back to defaults.');
    return [...DEFAULT_ADMIN_EMAILS];
  }
  return emails;
}

function generatePassword(): string {
  // 16 url-safe characters; printed once, changed at first sign-in.
  return randomBytes(12).toString('base64url');
}

function displayNameFor(email: string): string {
  return email.startsWith('michaeltsige') ? 'Michael Tsige' : 'Platform Operator';
}

function slugFor(name: string): string {
  return (
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'rentalo-hq'
  );
}

/** Prints the password line exactly once — only for accounts created here. */
function reportCreated(email: string, password: string): void {
  console.log(`  created : ${email}  password: ${password}`);
}

async function main() {
  const adminEmails = parseAdminEmails();
  const sharedPassword = process.env.SEED_PLATFORM_ADMIN_PASSWORD?.trim() || null;
  const demoPhone = (process.env.SEED_DEMO_PHONE ?? '').trim() || DEFAULT_DEMO_PHONE;
  const ownerOrgName = (process.env.SEED_OWNER_ORG_NAME ?? '').trim() || 'Rentalo HQ';
  const ownerOrgSlug = (process.env.SEED_OWNER_ORG_SLUG ?? '').trim() || slugFor(ownerOrgName);

  // --- platform administrators (create-if-missing, never re-written) ---------
  console.log('\nPlatform administrators');
  const admins: { id: string; email: string; fullName: string }[] = [];
  for (const email of adminEmails) {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      // The account stays exactly as it is (password included) — only ensure
      // the operator flag, which is the one thing this seed is for.
      if (!existing.isPlatformAdmin) {
        await prisma.user.update({ where: { id: existing.id }, data: { isPlatformAdmin: true } });
        console.log(`  exists : ${email}  (platform flag was missing — enabled)`);
      } else {
        console.log(`  exists : ${email}  (unchanged)`);
      }
      admins.push(existing);
      continue;
    }

    const password = sharedPassword ?? generatePassword();
    const created = await prisma.user.create({
      data: {
        email,
        fullName: displayNameFor(email),
        passwordHash: await hashPassword(password),
        language: 'en',
        calendar: 'ethiopian',
        // Operator accounts sign in with the password straight away — the email
        // verification loop is for customer signups.
        emailVerifiedAt: new Date(),
        isPlatformAdmin: true,
      },
    });
    admins.push(created);
    reportCreated(email, password);
  }
  const primary = admins[0];

  // --- operator organization (create-if-missing, never re-written) ----------
  console.log('\nOperator organization');
  let ownerOrg = await prisma.organization.findUnique({ where: { slug: ownerOrgSlug } });
  if (ownerOrg) {
    console.log(`  exists : ${ownerOrg.name} (${ownerOrg.slug}) — left as-is`);
  } else if (!primary) {
    console.warn('  no administrator accounts — skipping organization creation');
  } else {
    ownerOrg = await prisma.organization.create({
      data: {
        name: ownerOrgName,
        slug: ownerOrgSlug,
        currency: 'ETB',
        calendar: 'ethiopian',
        language: 'en',
        portfolioMode: 'self_owned',
        createdById: primary.id,
      },
    });

    // The hidden "self" owner every self-owned portfolio needs (mirrors signup).
    await prisma.owner.create({
      data: {
        organizationId: ownerOrg.id,
        name: primary.fullName,
        email: primary.email,
        defaultKey: 'self',
      },
    });

    // Materialise defaults as rows so later changes are data edits (mirrors
    // signup, minus billing questions the operator answers in the wizard).
    // onboardingStatus 'portfolio_pending' keeps the onboarding wizard active —
    // the operator should see the product the way a fresh customer does.
    const settings: [string, unknown][] = [
      ...Object.entries(DEFAULT_ORG_SETTINGS).filter(
        ([key]) => !['currency', 'defaultCalendar', 'defaultLanguage'].includes(key),
      ),
      ['onboardingStatus', 'portfolio_pending'],
    ];
    await prisma.organizationSetting.createMany({
      data: settings.map(([key, value]) => ({
        organizationId: ownerOrg.id,
        key,
        value: value as never,
        updatedById: primary.id,
      })),
    });
    console.log(`  created: ${ownerOrg.name} (${ownerOrg.slug})`);
  }

  // --- operator memberships (attach-if-missing; never move an account) ------
  if (ownerOrg) {
    for (const admin of admins) {
      const membership = await prisma.membership.findFirst({
        where: { userId: admin.id },
        include: { organization: true },
      });
      if (membership) {
        if (membership.organizationId === ownerOrg.id) {
          console.log(`  member : ${admin.email} — already in ${ownerOrg.name}`);
        } else {
          // One account, one organization: never silently move an existing
          // member out of their current organization.
          console.warn(
            `  skip   : ${admin.email} already belongs to "${membership.organization.name}" — left as-is`,
          );
        }
        continue;
      }
      await prisma.membership.create({
        data: {
          organizationId: ownerOrg.id,
          userId: admin.id,
          role: 'owner_admin',
          status: 'active',
          acceptedAt: new Date(),
        },
      });
      console.log(`  member : ${admin.email} — owner_admin of ${ownerOrg.name}`);
    }

    // Growth plan and unit cap for the operator org, but priced null: it is
    // internal (the schema documents null as "free/internal"), so platform MRR
    // counts only real customers. The console can change it any time.
    const existingSub = await prisma.subscription.findUnique({
      where: { organizationId: ownerOrg.id },
    });
    if (existingSub) {
      console.log(`  subscription exists (${existingSub.plan}) — left as-is`);
    } else {
      await prisma.subscription.create({
        data: {
          organizationId: ownerOrg.id,
          plan: 'growth',
          status: 'active',
          unitLimit: PLAN_DEFS.growth.unitLimit,
          priceMonthlyMinor: null,
          currency: ownerOrg.currency,
          periodStart: new Date(),
          notes: 'Operator organization — internal, not billed (seeded by prisma/seed-prod.ts).',
        },
      });
      console.log(
        `  subscription: growth (active, internal — no price, up to ${PLAN_DEFS.growth.unitLimit} units)`,
      );
    }
  }

  // --- demo organization wiring ----------------------------------------------
  console.log('\nDemo organization');
  const demoOrg = await prisma.organization.findUnique({ where: { slug: DEMO_SLUG } });
  if (!demoOrg) {
    console.warn('  demo organization not found — run `tsx prisma/seed.ts` first; skipping wiring.');
  } else {
    // Owner staff user: SMS notifications reach the whitelisted handset.
    const demoOwner = await prisma.user.findUnique({ where: { email: DEMO_OWNER_EMAIL } });
    if (demoOwner && demoOwner.phone !== demoPhone) {
      await prisma.user.update({ where: { id: demoOwner.id }, data: { phone: demoPhone } });
    }

    // First tenant + her portal account: the OTP portal login goes to the
    // whitelisted handset. Tenant.phone is what the OTP lookup matches;
    // User.phone is what the SMS provider sends to.
    const almaz = await prisma.tenant.findFirst({
      where: { organizationId: demoOrg.id, fullName: DEMO_TENANT_NAME },
    });
    if (!almaz) {
      console.warn(`  tenant "${DEMO_TENANT_NAME}" not found — skipping phone wiring.`);
    } else {
      await prisma.tenant.update({ where: { id: almaz.id }, data: { phone: demoPhone } });
      if (almaz.userId) {
        await prisma.user.update({ where: { id: almaz.userId }, data: { phone: demoPhone } });
      }
      console.log(`  tenant portal phone: ${demoPhone} (${DEMO_TENANT_NAME})`);
    }

    // Growth subscription so the console shows a paying demo customer.
    await prisma.subscription.upsert({
      where: { organizationId: demoOrg.id },
      create: {
        organizationId: demoOrg.id,
        plan: 'growth',
        status: 'active',
        unitLimit: PLAN_DEFS.growth.unitLimit,
        priceMonthlyMinor: BigInt(PLAN_DEFS.growth.suggestedMonthlyMinor),
        currency: demoOrg.currency,
        periodStart: new Date(),
        notes: 'Demo organization — seeded by prisma/seed-prod.ts.',
      },
      update: {
        plan: 'growth',
        status: 'active',
        unitLimit: PLAN_DEFS.growth.unitLimit,
        priceMonthlyMinor: BigInt(PLAN_DEFS.growth.suggestedMonthlyMinor),
        currency: demoOrg.currency,
      },
    });
    console.log(
      `  subscription: growth (active, ${(PLAN_DEFS.growth.suggestedMonthlyMinor / 100).toLocaleString('en-US')} ETB/mo, up to ${PLAN_DEFS.growth.unitLimit} units)`,
    );
  }

  const summary = ['', 'Production bootstrap complete.'];
  if (ownerOrg) {
    summary.push(
      `  - Operator organization "${ownerOrg.name}": sign in at /login with either`,
      '    operator account — the organization app loads, with the Platform group',
      '    in the nav rail. Change the generated password at first sign-in.',
    );
  }
  summary.push(
    `  - Demo organization stays a separate tenant; test its OTP portal at`,
    `    /portal/login with the whitelisted phone (${demoPhone}) once`,
    '    SMS_PROVIDER=sms-ethiopia is set in deploy/.env.',
    '',
  );
  console.log(summary.join('\n'));
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
