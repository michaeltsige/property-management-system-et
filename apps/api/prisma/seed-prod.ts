/**
 * Production bootstrap seed — the accounts the operator needs on day one.
 *
 * Run AFTER the demo seed (they chain in one command, see deploy/README.md §3a):
 *   tsx prisma/seed.ts && tsx prisma/seed-prod.ts
 *
 * What it creates:
 *  - Platform administrator accounts with NO organization membership. They are
 *    SaaS operators only: signing in mints a platform-only session (org: null)
 *    whose whole surface is the platform console.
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
 *   SEED_DEMO_PHONE              the real phone to wire the demo data to
 *
 * Safe to re-run: existing accounts are never re-written (only the platform
 * flag is ensured), and passwords are printed exactly once, at creation.
 */

import { PrismaClient } from '@prisma/client';
import { randomBytes } from 'node:crypto';

import { PLAN_DEFS } from '@pms/shared';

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

/** Prints the password line exactly once — only for accounts created here. */
function reportCreated(email: string, password: string): void {
  console.log(`  created : ${email}  password: ${password}`);
}

async function main() {
  const adminEmails = parseAdminEmails();
  const sharedPassword = process.env.SEED_PLATFORM_ADMIN_PASSWORD?.trim() || null;
  const demoPhone = (process.env.SEED_DEMO_PHONE ?? '').trim() || DEFAULT_DEMO_PHONE;

  // --- platform administrators (create-if-missing, never re-written) ---------
  console.log('\nPlatform administrators');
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
      continue;
    }

    const password = sharedPassword ?? generatePassword();
    await prisma.user.create({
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
    reportCreated(email, password);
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

  console.log(
    [
      '',
      'Production bootstrap complete.',
      '  - Sign in as an operator at /login; the session opens the platform console.',
      '    Change the generated password at first sign-in.',
      '  - Test the OTP portal at /portal/login with the whitelisted phone',
      `    (${demoPhone}) once SMS_PROVIDER=sms-ethiopia is set in deploy/.env.`,
      '',
    ].join('\n'),
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
