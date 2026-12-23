/**
 * Platform administration: the SaaS operator console.
 *
 * Every route here requires `isPlatformAdmin` (the flag comes from the database
 * on every request, so flipping it takes effect immediately). The console works
 * across organizations — it is the only API surface that does — and every
 * mutation is audit-logged against the affected organization with the operator
 * as the actor.
 *
 * Scope notes:
 * - Lifecycle: suspending or closing an organization blocks every future
 *   request from its staff (membership re-read per request) and its tenants
 *   (OTP login re-checks the org), and revokes its live sessions. `closed` is
 *   final by policy — there is no reopen, because a closed customer's data may
 *   already be scheduled for deletion.
 * - Billing: subscriptions are managed offline for now (invoices/bank
 *   transfer), because Chapa has no auto-recurring product. The row records
 *   what was agreed: plan, status, period, price. `unitLimit` is enforced when
 *   a unit is created, so an expired/downgraded customer cannot grow into a
 *   plan they have not paid for.
 */

import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';

import { translationOverrideSchema } from '@pms/shared';
import { PLAN_DEFS, type PlanId } from '@pms/shared';
import { paginationSchema, platformOrgStatusSchema, platformSubscriptionSchema, uuidSchema } from '@pms/shared';
import type { LanguageCode } from '@pms/calendar';
import {
  exportSourceTemplate,
  lintCatalogs,
  parseCsv,
  toCsv,
  translationManagerRows,
  TRANSLATION_CSV_HEADER,
  type TranslationOverride,
  type TranslationStatus,
} from '@pms/i18n';

import { getPrisma } from '../lib/prisma.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { pstr, str } from '../lib/query.js';
import { requireAuth } from '../middleware/context.js';
import { requirePlatformAdmin } from '../middleware/rbac.js';
import { validate } from '../middleware/validate.js';
import { recordAudit } from '../services/audit.js';

export const platformRouter = Router();

// Everything under /platform is authenticated twice: a valid token first
// (requireAuth populates req.auth), then the platform flag (requirePlatformAdmin).
platformRouter.use('/platform', requireAuth, requirePlatformAdmin());

const idParamsSchema = z.object({ organizationId: uuidSchema });

/** Aggregate portfolio counts for one organization, in one grouped query. */
function countsFor(prisma: Prisma.TransactionClient | ReturnType<typeof getPrisma>, organizationId: string) {
  return Promise.all([
    prisma.membership.count({ where: { organizationId, status: 'active' } }),
    prisma.unit.count({ where: { organizationId, deletedAt: null } }),
    prisma.tenant.count({ where: { organizationId, deletedAt: null } }),
    prisma.lease.count({ where: { organizationId, status: 'active' } }),
    prisma.property.count({ where: { organizationId, deletedAt: null } }),
  ]);
}

type Counts = { members: number; units: number; tenants: number; leases: number; properties: number };

async function countsMap(
  prisma: ReturnType<typeof getPrisma>,
  organizationIds: string[],
): Promise<Map<string, Counts>> {
  const map = new Map<string, Counts>();
  await Promise.all(
    organizationIds.map(async (organizationId) => {
      const [members, units, tenants, leases, properties] = await countsFor(prisma, organizationId);
      map.set(organizationId, { members, units, tenants, leases, properties });
    }),
  );
  return map;
}

// ---------------------------------------------------------------------------
// Stats — the headline numbers of the whole platform
// ---------------------------------------------------------------------------

platformRouter.get('/platform/stats', async (_req, res, next) => {
  try {
    const prisma = getPrisma();
    const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [orgsByStatus, subsByPlan, totalUnits, totalTenants, activeLeases, newOrgs30d, monthPayments] =
      await Promise.all([
        prisma.organization.groupBy({ by: ['status'], _count: { _all: true } }),
        prisma.subscription.groupBy({ by: ['plan', 'status'], _count: { _all: true } }),
        prisma.unit.count({ where: { deletedAt: null } }),
        prisma.tenant.count({ where: { deletedAt: null } }),
        prisma.lease.count({ where: { status: 'active' } }),
        prisma.organization.count({ where: { createdAt: { gte: monthAgo } } }),
        // MRR proxy: sum of monthly prices over subscriptions currently in
        // good standing (active or trialing). past_due/cancelled excluded so
        // the number stays honest about money actually being owed-and-current.
        prisma.subscription.aggregate({
          where: { status: { in: ['active', 'trialing'] }, priceMonthlyMinor: { not: null } },
          _sum: { priceMonthlyMinor: true },
        }),
      ]);

    const organizationsByStatus = Object.fromEntries(
      orgsByStatus.map((row) => [row.status, row._count._all]),
    );
    const subscriptionsByPlan = Object.fromEntries(
      subsByPlan.map((row) => [`${row.plan}:${row.status}`, row._count._all]),
    );

    res.json({
      organizations: {
        total: Object.values(organizationsByStatus).reduce((a, b) => a + b, 0),
        byStatus: organizationsByStatus,
        newLast30Days: newOrgs30d,
      },
      subscriptions: { byPlanAndStatus: subscriptionsByPlan },
      portfolio: { units: totalUnits, tenants: totalTenants, activeLeases },
      /** Sum of active/trialing monthly prices, minor units as a string. */
      mrrMinor: (monthPayments._sum.priceMonthlyMinor ?? 0n).toString(),
    });
  } catch (error) {
    next(error);
  }
});

// ---------------------------------------------------------------------------
// Organizations — list and detail
// ---------------------------------------------------------------------------

platformRouter.get(
  '/platform/orgs',
  validate({ query: paginationSchema.partial() }),
  async (req, res, next) => {
    try {
      const prisma = getPrisma();
      const search = str(req.query.search);
      const organizations = await prisma.organization.findMany({
        where: search
          ? { OR: [{ name: { contains: search, mode: 'insensitive' } }, { slug: { contains: search, mode: 'insensitive' } }] }
          : undefined,
        include: { subscription: true },
        orderBy: { createdAt: 'desc' },
        take: 200,
      });

      const counts = await countsMap(prisma, organizations.map((o) => o.id));

      res.json({
        organizations: organizations.map((organization) => {
          const { subscription, ...rest } = organization;
          return {
            ...rest,
            subscription: subscription ? { ...subscription, priceMonthlyMinor: subscription.priceMonthlyMinor?.toString() ?? null } : null,
            counts: counts.get(organization.id) ?? { members: 0, units: 0, tenants: 0, leases: 0, properties: 0 },
          };
        }),
        total: organizations.length,
      });
    } catch (error) {
      next(error);
    }
  },
);

platformRouter.get('/platform/orgs/:organizationId', validate({ params: idParamsSchema }), async (req, res, next) => {
  try {
    const prisma = getPrisma();
    const organizationId = pstr(req, 'organizationId');
    const organization = await prisma.organization.findUnique({
      where: { id: organizationId },
      include: {
        subscription: true,
        memberships: {
          where: { status: { in: ['active', 'invited'] } },
          include: { user: { select: { id: true, email: true, fullName: true, lastLoginAt: true, isActive: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!organization) throw notFound('Organization not found');

    const [counts, recentPayments, recentAudit] = await Promise.all([
      countsFor(prisma, organizationId).then(([members, units, tenants, leases, properties]) => ({
        members,
        units,
        tenants,
        leases,
        properties,
      })),
      prisma.payment.findMany({
        where: { organizationId, status: 'succeeded' },
        orderBy: { paidAt: 'desc' },
        take: 5,
        select: { id: true, amountMinor: true, currency: true, method: true, status: true, paidAt: true },
      }),
      prisma.auditLog.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: { id: true, action: true, entityType: true, createdAt: true },
      }),
    ]);

    const { subscription, memberships, ...rest } = organization;
    res.json({
      organization: {
        ...rest,
        subscription: subscription
          ? { ...subscription, priceMonthlyMinor: subscription.priceMonthlyMinor?.toString() ?? null }
          : null,
        counts,
        members: memberships.map((m) => ({
          id: m.id,
          role: m.role,
          status: m.status,
          email: m.user.email,
          fullName: m.user.fullName,
          lastLoginAt: m.user.lastLoginAt,
        })),
        recentPayments: recentPayments.map((p) => ({ ...p, amountMinor: p.amountMinor.toString() })),
        recentAudit,
      },
    });
  } catch (error) {
    next(error);
  }
});

// ---------------------------------------------------------------------------
// Lifecycle — suspend / activate / close
// ---------------------------------------------------------------------------

platformRouter.post(
  '/platform/orgs/:organizationId/status',
  validate({ params: idParamsSchema, body: platformOrgStatusSchema }),
  async (req, res, next) => {
    try {
      const prisma = getPrisma();
      const organizationId = pstr(req, 'organizationId');
      const { status, reason } = req.body;

      const organization = await prisma.organization.findUnique({ where: { id: organizationId } });
      if (!organization) throw notFound('Organization not found');
      if (organization.status === status) throw conflict(`Organization is already ${status}`);
      if (organization.status === 'closed') throw conflict('A closed organization cannot change status');
      if (status === 'closed' && organization.status !== 'suspended') {
        // Closing a live customer is a two-step action: suspend first, so the
        // decision is always deliberate and auditable.
        throw conflict('Suspend the organization before closing it');
      }

      const updated = await prisma.$transaction(async (tx) => {
        const row = await tx.organization.update({
          where: { id: organizationId },
          data: { status },
        });
        // Revoke every live session in the organization (staff and portal).
        // Request-scoped enforcement would kick them out on their next call
        // anyway; revoking here means their refresh cookie dies too.
        await tx.authSession.updateMany({
          where: { organizationId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        return row;
      });

      await recordAudit(prisma, {
        organizationId,
        actorUserId: req.auth?.userId,
        action: 'update',
        entityType: 'Organization',
        entityId: organizationId,
        before: { status: organization.status },
        after: { status, reason: reason ?? null },
        requestId: req.requestId,
      });

      res.json({ organization: { id: updated.id, status: updated.status } });
    } catch (error) {
      next(error);
    }
  },
);

// ---------------------------------------------------------------------------
// Subscription — plan, period, price
// ---------------------------------------------------------------------------

platformRouter.put(
  '/platform/orgs/:organizationId/subscription',
  validate({ params: idParamsSchema, body: platformSubscriptionSchema }),
  async (req, res, next) => {
    try {
      const prisma = getPrisma();
      const organizationId = pstr(req, 'organizationId');
      const organization = await prisma.organization.findUnique({
        where: { id: organizationId },
        include: { subscription: true },
      });
      if (!organization) throw notFound('Organization not found');

      const input = req.body;
      const plan: PlanId = input.plan;
      // unitLimit follows the plan unless the operator overrides it explicitly.
      const unitLimit =
        input.unitLimit !== undefined ? input.unitLimit : (PLAN_DEFS[plan]?.unitLimit ?? null);
      const data = {
        plan,
        status: input.status,
        unitLimit,
        priceMonthlyMinor:
          input.priceMonthlyMinor === undefined
            ? undefined
            : input.priceMonthlyMinor === null
              ? null
              : BigInt(input.priceMonthlyMinor),
        currency: input.currency,
        periodStart: input.periodStart ? new Date(input.periodStart) : undefined,
        periodEnd:
          input.periodEnd === undefined ? undefined : input.periodEnd === null ? null : new Date(input.periodEnd),
        notes: input.notes,
      };

      const subscription = await prisma.subscription.upsert({
        where: { organizationId },
        create: {
          organizationId,
          plan: data.plan,
          status: data.status,
          unitLimit,
          priceMonthlyMinor: data.priceMonthlyMinor ?? null,
          currency: data.currency ?? organization.currency,
          periodStart: data.periodStart ?? new Date(),
          periodEnd: data.periodEnd ?? null,
          notes: data.notes ?? null,
        },
        update: {
          plan: data.plan,
          status: data.status,
          unitLimit,
          priceMonthlyMinor: data.priceMonthlyMinor,
          currency: data.currency,
          periodStart: data.periodStart,
          periodEnd: data.periodEnd,
          notes: data.notes,
        },
      });

      await recordAudit(prisma, {
        organizationId,
        actorUserId: req.auth?.userId,
        action: 'update',
        entityType: 'Subscription',
        entityId: subscription.id,
        before: organization.subscription
          ? { plan: organization.subscription.plan, status: organization.subscription.status }
          : null,
        after: { plan: subscription.plan, status: subscription.status },
        requestId: req.requestId,
      });

      res.json({ subscription: { ...subscription, priceMonthlyMinor: subscription.priceMonthlyMinor?.toString() ?? null } });
    } catch (error) {
      next(error);
    }
  },
);

// ---------------------------------------------------------------------------
// Translations — platform-wide override management (owner request 2026-12-23:
// one set of translations for the whole project, set here and nowhere else).
// Since migration 20261223090000 every override row is global
// (organizationId IS NULL), and a partial unique index guarantees one row per
// (key, language). The compound @@unique cannot express that (NULLs are
// distinct in Postgres), which is also why these routes write with
// findFirst + create/update instead of a compound upsert: the unique input
// would have to carry a null organizationId, which Prisma cannot target.
// ---------------------------------------------------------------------------

const platformLanguageQuery = z.object({ language: z.enum(['en', 'am', 'om', 'ti']).default('en') });

type PrismaClient = ReturnType<typeof getPrisma>;

async function loadGlobalOverrides(prisma: PrismaClient | Prisma.TransactionClient): Promise<TranslationOverride[]> {
  const rows = await prisma.translationOverride.findMany({ where: { organizationId: null } });
  return rows.map((row) => ({
    key: row.key,
    language: row.language as LanguageCode,
    text: row.text,
    organizationId: row.organizationId as string | null,
    status: row.status as TranslationStatus,
  }));
}

/** findFirst + create/update for one global override, plus its revision row. */
async function writeGlobalOverride(
  tx: Prisma.TransactionClient,
  input: {
    key: string;
    language: string;
    text: string;
    status: TranslationStatus;
    actorUserId: string | null;
    /** Revision label; defaults to create/update by whether the row existed. */
    changeType?: 'create' | 'update' | 'import';
  },
) {
  const existing = await tx.translationOverride.findFirst({
    where: { organizationId: null, key: input.key, language: input.language },
  });
  const reviewed = input.status === 'reviewed';
  const saved = existing
    ? await tx.translationOverride.update({
        where: { id: existing.id },
        data: {
          text: input.text,
          status: input.status,
          reviewedById: reviewed ? input.actorUserId : null,
          reviewedAt: reviewed ? new Date() : null,
        },
      })
    : await tx.translationOverride.create({
        data: {
          organizationId: null,
          key: input.key,
          language: input.language,
          text: input.text,
          status: input.status,
          reviewedById: reviewed ? input.actorUserId : null,
          reviewedAt: reviewed ? new Date() : null,
        },
      });

  await tx.translationRevision.create({
    data: {
      overrideId: saved.id,
      previousText: existing?.text ?? null,
      newText: input.text,
      changeType: input.changeType ?? (existing ? 'update' : 'create'),
      changedById: input.actorUserId,
    },
  });

  return { saved, existed: existing != null };
}

/** Every key with English, the current global text and its status. */
platformRouter.get(
  '/platform/translations',
  validate({ query: platformLanguageQuery }),
  async (req, res, next) => {
    try {
      const prisma = getPrisma();
      const overrides = await loadGlobalOverrides(prisma);
      const language = (str(req.query.language) ?? 'en') as LanguageCode;
      const rows = translationManagerRows(language, { organizationId: null, overrides });
      res.json({ rows, coverage: lintCatalogs().coverage });
    } catch (error) {
      next(error);
    }
  },
);

/** CSV of the current global rows (or the empty source template). */
platformRouter.get(
  '/platform/translations/export',
  validate({ query: platformLanguageQuery.extend({ template: z.coerce.boolean().default(false) }) }),
  async (req, res, next) => {
    try {
      const language = (str(req.query.language) ?? 'en') as LanguageCode;
      if (str(req.query.template) === 'true') {
        res.type('text/csv').send(exportSourceTemplate());
        return;
      }
      const prisma = getPrisma();
      const overrides = await loadGlobalOverrides(prisma);
      const rows = translationManagerRows(language, { organizationId: null, overrides }).map((row) => ({
        key: row.key,
        language: row.language,
        status: row.status,
        text: row.current,
        organizationId: null,
      }));
      res.type('text/csv').send(toCsv(rows));
    } catch (error) {
      next(error);
    }
  },
);

/**
 * Import a CSV produced by /export (the browser reads the file and posts its
 * text, so no multipart parser is needed). Rows become GLOBAL overrides with
 * history, exactly like the per-organization import that used to live under
 * /translations/import.
 */
platformRouter.post(
  '/platform/translations/import',
  validate({
    body: z.object({
      csv: z.string().min(1),
      /** Mark imported rows as reviewed (only after a human checked them). */
      status: z.enum(['machine_draft', 'unreviewed', 'reviewed']).default('unreviewed'),
      dryRun: z.boolean().default(true),
    }),
  }),
  async (req, res, next) => {
    try {
      const parsed = parseCsv(req.body.csv);
      const header = (parsed[0] ?? []).map((value) => value.trim().toLowerCase());
      if (header.join(',') !== TRANSLATION_CSV_HEADER.join(',')) {
        throw badRequest(`Unexpected CSV header. Expected: ${TRANSLATION_CSV_HEADER.join(',')}`);
      }

      // A row needs a key, a target language and non-blank text: a
      // whitespace-only "translation" would blank out the key's UI once
      // imported (the resolver guards against it, but reject it here too).
      const rows = parsed
        .slice(1)
        .filter((values) => values.length >= 4 && values[0]?.trim() && values[3]?.trim());
      if (req.body.dryRun) {
        res.json({ dryRun: true, wouldImport: rows.length });
        return;
      }

      const imported = await getPrisma().$transaction(async (tx) => {
        let imported = 0;
        for (const values of rows) {
          const [rawKey, rawLanguage, , rawText] = values as [string, string, string, string];
          const key = rawKey.trim();
          const language = rawLanguage.trim();
          const text = rawText.trim();
          if (!['am', 'om', 'ti'].includes(language)) continue;

          // History records every imported row as an 'import' change, whether
          // it created the override or replaced its text (mirrors the old
          // per-organization import's revision trail).
          await writeGlobalOverride(tx, {
            key,
            language,
            text,
            status: req.body.status,
            actorUserId: req.auth?.userId ?? null,
            changeType: 'import',
          });
          imported += 1;
        }
        return imported;
      });

      await recordAudit(getPrisma(), {
        organizationId: null,
        actorUserId: req.auth?.userId,
        action: 'update',
        entityType: 'TranslationOverride',
        entityId: null,
        after: { imported, status: req.body.status },
        requestId: req.requestId,
      });

      res.json({ dryRun: false, imported });
    } catch (error) {
      next(error);
    }
  },
);

/** Create or update the GLOBAL override for one key. */
platformRouter.put(
  '/platform/translations/:key',
  validate({
    params: z.object({ key: z.string().min(3) }),
    body: translationOverrideSchema.omit({ key: true, organizationId: true }),
  }),
  async (req, res, next) => {
    try {
      const key = pstr(req, 'key');
      const language = req.body.language as string;
      const saved = await getPrisma().$transaction(async (tx) => {
        const { saved, existed } = await writeGlobalOverride(tx, {
          key,
          language,
          text: req.body.text,
          status: req.body.status,
          actorUserId: req.auth?.userId ?? null,
        });
        await recordAudit(tx, {
          organizationId: null,
          actorUserId: req.auth?.userId,
          action: existed ? 'update' : 'create',
          entityType: 'TranslationOverride',
          entityId: saved.id,
          before: null,
          after: { key, language, status: saved.status },
          requestId: req.requestId,
        });
        return saved;
      });

      res.json({ override: saved });
    } catch (error) {
      next(error);
    }
  },
);

/** Remove the GLOBAL override so the shipped catalog is used again (history is kept). */
platformRouter.delete(
  '/platform/translations/:key',
  validate({
    params: z.object({ key: z.string().min(3) }),
    query: z.object({ language: z.enum(['en', 'am', 'om', 'ti']) }),
  }),
  async (req, res, next) => {
    try {
      const prisma = getPrisma();
      const existing = await prisma.translationOverride.findFirst({
        where: { organizationId: null, key: pstr(req, 'key'), language: str(req.query.language) ?? 'en' },
      });
      if (!existing) throw notFound('No global override exists for this key');

      await prisma.$transaction(async (tx) => {
        await tx.translationRevision.create({
          data: {
            overrideId: existing.id,
            previousText: existing.text,
            newText: '',
            changeType: 'revert',
            changedById: req.auth?.userId ?? null,
          },
        });
        await tx.translationOverride.delete({ where: { id: existing.id } });
        await recordAudit(tx, {
          organizationId: null,
          actorUserId: req.auth?.userId,
          action: 'delete',
          entityType: 'TranslationOverride',
          entityId: existing.id,
          before: { key: existing.key, language: existing.language, text: existing.text },
          requestId: req.requestId,
        });
      });

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  },
);

/** Edit history for a key: who changed what, and when. */
platformRouter.get(
  '/platform/translations/:key/history',
  validate({
    params: z.object({ key: z.string().min(3) }),
    query: z.object({ language: z.string().min(2).max(2) }),
  }),
  async (req, res, next) => {
    try {
      const override = await getPrisma().translationOverride.findFirst({
        where: { organizationId: null, key: pstr(req, 'key'), language: str(req.query.language) ?? 'en' },
      });
      if (!override) {
        res.json({ revisions: [] });
        return;
      }
      const revisions = await getPrisma().translationRevision.findMany({
        where: { overrideId: override.id },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      res.json({ revisions });
    } catch (error) {
      next(error);
    }
  },
);
