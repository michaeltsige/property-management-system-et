/**
 * Reporting.
 *
 * Every figure is computed from the ledger and the portfolio tables — no stored
 * totals, so a report can never drift from the transactions it summarises.
 * Period keys honour the lease's billing calendar, which is why `periodForDate`
 * is used rather than `getMonth()`. The Ethiopian schedule carries twelve
 * billed months: Pagume (civil month 13) is folded onto Nehasse — see
 * `toBilledPeriod` / `billedPeriodForDate` in `@pms/calendar`.
 */

import { Router } from 'express';
import { z } from 'zod';

import { reportQuerySchema, uuidSchema } from '@pms/shared';
import {
  billedPeriodForDate,
  billedPeriodSpan,
  civilToUtcDate,
  shiftBilledPeriod,
  toBilledPeriod,
  utcDateToCivil,
  type BillingPeriod,
  type CalendarKind,
} from '@pms/calendar';

import { getPrisma } from '../lib/prisma.js';
import { str } from '../lib/query.js';
import { organizationIdOf } from '../middleware/context.js';
import { requirePermission } from '../middleware/rbac.js';
import { validate } from '../middleware/validate.js';

export const reportsRouter = Router();

/** Arrears buckets, in days past due. */
const AGING_BUCKETS = [
  { key: 'current', label: 'Not yet due', from: -Infinity, to: 0 },
  { key: 'days_1_30', label: '1–30 days', from: 1, to: 30 },
  { key: 'days_31_60', label: '31–60 days', from: 31, to: 60 },
  { key: 'days_61_90', label: '61–90 days', from: 61, to: 90 },
  { key: 'days_90_plus', label: 'Over 90 days', from: 91, to: Infinity },
] as const;

async function resolveOrganizationScope(req: Parameters<typeof organizationIdOf>[0]) {
  const organizationId = organizationIdOf(req);
  const prisma = getPrisma();
  const organization = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
  return { organizationId, prisma, organization };
}

function periodFromQuery(
  query: { periodKey?: string; calendar?: string },
  fallbackCalendar: CalendarKind,
): BillingPeriod {
  const calendar = (query.calendar as CalendarKind | undefined) ?? fallbackCalendar;
  if (query.periodKey) {
    const [year, month] = query.periodKey.split('-').map(Number);
    return toBilledPeriod({ calendar, year: year!, month: month!, key: query.periodKey });
  }
  return billedPeriodForDate(utcDateToCivil(new Date(), calendar));
}

/** UTC window of a (folded) billed period — Ethiopian Nehasse runs through Pagume. */
function billedPeriodUtcWindow(period: BillingPeriod): { from: Date; to: Date } {
  const span = billedPeriodSpan(period);
  return { from: civilToUtcDate(span.from), to: civilToUtcDate(span.to) };
}

/**
 * Portfolio summary — the numbers on the dashboard.
 *
 * "Expected" is what the leases say should have been charged this period;
 * "collected" is what was actually received in it; "arrears" is everything unpaid
 * up to today, regardless of period.
 */
reportsRouter.get(
  '/reports/summary',
  requirePermission('reports.read'),
  // `propertyId` scopes the whole summary to one property — the sidebar
  // "Property scope" on the dashboard. Absent = organization-wide.
  validate({ query: reportQuerySchema.partial().extend({ propertyId: uuidSchema.optional() }) }),
  async (req, res, next) => {
    try {
      const { organizationId, prisma, organization } = await resolveOrganizationScope(req);
      const propertyId = str(req.query.propertyId);
      const calendar =
        (str(req.query.calendar) as CalendarKind | undefined) ?? (organization.calendar as CalendarKind);
      const period = periodFromQuery(
        { periodKey: str(req.query.periodKey), calendar: str(req.query.calendar) },
        calendar,
      );

      // The billed window: for Ethiopian Nehasse this runs through Pagume's last
      // day, so money that arrived during the Pagume days still counts in the
      // month it rides with instead of vanishing between periods.
      const window = billedPeriodUtcWindow(period);
      const periodFrom = window.from;
      const periodTo = window.to;
      const now = new Date();

      // A property scope narrows every count the same way the list screens
      // filter locally: units and work orders carry the property directly;
      // tenants, leases and money go through the lease (lease → unit →
      // property). Manual ledger rows without a lease cannot be placed in a
      // property, so a scoped summary excludes them.
      const scopedUnit = propertyId ? { propertyId } : {};
      const scopedLease = propertyId ? { unit: { propertyId } } : {};
      const scopedCharge = propertyId ? { lease: { is: { unit: { is: { propertyId } } } } } : {};
      const scopedPayment = scopedCharge;

      const [
        units,
        occupied,
        properties,
        tenants,
        activeLeases,
        openWorkOrders,
        periodCharges,
        periodPayments,
        arrearsCharges,
      ] = await Promise.all([
        prisma.unit.count({ where: { organizationId, deletedAt: null, ...scopedUnit } }),
        prisma.unit.count({ where: { organizationId, deletedAt: null, status: 'occupied', ...scopedUnit } }),
        prisma.property.count({ where: { organizationId, deletedAt: null, ...(propertyId ? { id: propertyId } : {}) } }),
        prisma.tenant.count({
          where: { organizationId, deletedAt: null, ...(propertyId ? { leases: { some: scopedLease } } : {}) },
        }),
        prisma.lease.count({ where: { organizationId, deletedAt: null, status: 'active', ...scopedLease } }),
        prisma.workOrder.count({
          where: { organizationId, ...scopedUnit, status: { in: ['open', 'assigned', 'in_progress', 'on_hold'] } },
        }),
        // Expected = what was BILLED for this period. Quarterly/annual charges are
        // raised once but span several periods; keying on the charge's own period
        // start inside this period keeps them in the month they are billed instead
        // of dropping them (the old start>=from AND end<=to test excluded them).
        prisma.charge.findMany({
          where: {
            organizationId,
            periodStart: { gte: periodFrom, lte: periodTo },
            status: { in: ['open', 'partial', 'paid'] },
            ...scopedCharge,
          },
          select: { amountMinor: true, currency: true, status: true },
        }),
        // Collected must exclude deposit money: a deposit is held, not revenue.
        prisma.payment.findMany({
          where: {
            organizationId,
            status: 'succeeded',
            paidAt: { gte: periodFrom, lte: periodTo },
            ...scopedPayment,
          },
          select: {
            amountMinor: true,
            currency: true,
            allocations: { select: { amountMinor: true, charge: { select: { type: true } } } },
          },
        }),
        prisma.charge.findMany({
          where: {
            organizationId,
            status: { in: ['open', 'partial'] },
            dueDate: { lt: now },
            ...scopedCharge,
          },
          select: { amountMinor: true, paidMinor: true, currency: true },
        }),
      ]);

      // Per-currency books: mixing currencies into one sum produces a number in
      // no currency at all.
      const expectedByCurrency = new Map<string, bigint>();
      for (const charge of periodCharges) {
        expectedByCurrency.set(
          charge.currency,
          (expectedByCurrency.get(charge.currency) ?? 0n) + charge.amountMinor,
        );
      }
      const collectedByCurrency = new Map<string, bigint>();
      for (const payment of periodPayments) {
        const depositPart = payment.allocations.reduce(
          (sum, allocation) => (allocation.charge.type === 'deposit' ? sum + allocation.amountMinor : sum),
          0n,
        );
        collectedByCurrency.set(
          payment.currency,
          (collectedByCurrency.get(payment.currency) ?? 0n) + (payment.amountMinor - depositPart),
        );
      }
      const arrearsByCurrency = new Map<string, bigint>();
      for (const charge of arrearsCharges) {
        const outstanding = charge.amountMinor - charge.paidMinor;
        if (outstanding > 0n) {
          arrearsByCurrency.set(
            charge.currency,
            (arrearsByCurrency.get(charge.currency) ?? 0n) + outstanding,
          );
        }
      }

      const currency = organization.currency;
      const expectedMinor = expectedByCurrency.get(currency) ?? 0n;
      const collectedMinor = collectedByCurrency.get(currency) ?? 0n;
      const arrearsMinor = arrearsByCurrency.get(currency) ?? 0n;

      // Rent-roll composition for the period: how much of what was billed sits
      // in each charge status. Billed amounts (not outstanding) — this is what
      // the dashboard's by-status donut draws; outstanding money already has
      // the arrears picture.
      const statusAmounts = { open: 0n, partial: 0n, paid: 0n } as Record<
        'open' | 'partial' | 'paid',
        bigint
      >;
      for (const charge of periodCharges) {
        if (charge.currency === currency && charge.status in statusAmounts) {
          statusAmounts[charge.status as 'open' | 'partial' | 'paid'] += charge.amountMinor;
        }
      }
      const allCurrencies = [
        ...new Set([...expectedByCurrency.keys(), ...collectedByCurrency.keys(), ...arrearsByCurrency.keys()]),
      ].sort();

      res.json({
        organization: {
          currency,
          calendar: organization.calendar,
          language: organization.language,
        },
        portfolio: {
          properties,
          units,
          occupiedUnits: occupied,
          vacantUnits: units - occupied,
          occupancyRate: units === 0 ? 0 : Number(((occupied / units) * 100).toFixed(2)),
          tenants,
          activeLeases,
          openWorkOrders,
        },
        period: {
          key: period.key,
          calendar: period.calendar,
          from: periodFrom,
          to: periodTo,
        },
        money: {
          currency,
          expectedMinor: expectedMinor.toString(),
          collectedMinor: collectedMinor.toString(),
          collectionRate:
            expectedMinor === 0n
              ? null
              : Number(((Number(collectedMinor) / Number(expectedMinor)) * 100).toFixed(2)),
          arrearsMinor: arrearsMinor.toString(),
          chargesRaised: periodCharges.length,
          chargesByStatus: {
            openMinor: statusAmounts.open.toString(),
            partialMinor: statusAmounts.partial.toString(),
            paidMinor: statusAmounts.paid.toString(),
          },
          paymentsRecorded: periodPayments.length,
          // Every currency that moved in this period, so nothing disappears
          // because it is not the organization default.
          currencies: allCurrencies.map((code) => ({
            currency: code,
            expectedMinor: (expectedByCurrency.get(code) ?? 0n).toString(),
            collectedMinor: (collectedByCurrency.get(code) ?? 0n).toString(),
            arrearsMinor: (arrearsByCurrency.get(code) ?? 0n).toString(),
          })),
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * Rent roll: one row per active lease with what is due for the period, what has
 * been paid against it and what is outstanding overall.
 */
reportsRouter.get(
  '/reports/rent-roll',
  requirePermission('reports.read'),
  validate({ query: reportQuerySchema.partial().extend({ propertyId: uuidSchema.optional() }) }),
  async (req, res, next) => {
    try {
      const { organizationId, prisma, organization } = await resolveOrganizationScope(req);
      const propertyId = str(req.query.propertyId);
      const calendar =
        (str(req.query.calendar) as CalendarKind | undefined) ?? (organization.calendar as CalendarKind);
      const period = periodFromQuery(
        { periodKey: str(req.query.periodKey), calendar: str(req.query.calendar) },
        calendar,
      );

      const leases = await prisma.lease.findMany({
        where: {
          organizationId,
          deletedAt: null,
          status: 'active',
          ...(propertyId ? { unit: { propertyId } } : {}),
        },
        include: {
          tenant: { select: { id: true, fullName: true, phone: true } },
          unit: {
            select: {
              id: true,
              label: true,
              property: { select: { id: true, name: true, regionCode: true } },
            },
          },
        },
        orderBy: [{ unit: { propertyId: 'asc' } }, { unit: { label: 'asc' } }],
      });

      const leaseIds = leases.map((lease) => lease.id);
      const charges = leaseIds.length
        ? await prisma.charge.findMany({
            where: { organizationId, leaseId: { in: leaseIds } },
            select: {
              leaseId: true,
              periodKey: true,
              periodCalendar: true,
              amountMinor: true,
              paidMinor: true,
              status: true,
              dueDate: true,
            },
          })
        : [];

      const rows = leases.map((lease) => {
        const leaseCharges = charges.filter((charge) => charge.leaseId === lease.id);
        const forPeriod = leaseCharges.filter(
          (charge) => charge.periodKey === period.key && charge.periodCalendar === period.calendar,
        );
        const periodDueMinor = forPeriod.reduce((sum, charge) => sum + charge.amountMinor, 0n);
        const periodPaidMinor = forPeriod.reduce((sum, charge) => sum + charge.paidMinor, 0n);
        const outstandingMinor = leaseCharges
          .filter((charge) => charge.status === 'open' || charge.status === 'partial')
          .reduce((sum, charge) => sum + (charge.amountMinor - charge.paidMinor), 0n);
        const creditMinor = leaseCharges
          .filter((charge) => charge.paidMinor > charge.amountMinor)
          .reduce((sum, charge) => sum + (charge.paidMinor - charge.amountMinor), 0n);

        return {
          leaseId: lease.id,
          property: lease.unit.property,
          unit: { id: lease.unit.id, label: lease.unit.label },
          tenant: lease.tenant,
          billingCalendar: lease.billingCalendar,
          rentAmountMinor: lease.rentAmountMinor.toString(),
          currency: lease.currency,
          dueDayOfMonth: lease.dueDayOfMonth,
          period: { key: period.key, calendar: period.calendar },
          periodDueMinor: periodDueMinor.toString(),
          periodPaidMinor: periodPaidMinor.toString(),
          outstandingMinor: outstandingMinor.toString(),
          creditMinor: creditMinor.toString(),
          periodCharged: forPeriod.length > 0,
        };
      });

      // Totals per currency: rows carry the lease's own currency, and adding ETB
      // to USD produces a number in neither.
      const totalsByCurrency = new Map<string, { dueMinor: bigint; paidMinor: bigint; outstandingMinor: bigint }>();
      for (const row of rows) {
        const bucket = totalsByCurrency.get(row.currency) ?? {
          dueMinor: 0n,
          paidMinor: 0n,
          outstandingMinor: 0n,
        };
        bucket.dueMinor += BigInt(row.periodDueMinor);
        bucket.paidMinor += BigInt(row.periodPaidMinor);
        bucket.outstandingMinor += BigInt(row.outstandingMinor);
        totalsByCurrency.set(row.currency, bucket);
      }
      const primary = totalsByCurrency.get(organization.currency) ?? {
        dueMinor: 0n,
        paidMinor: 0n,
        outstandingMinor: 0n,
      };

      res.json({
        period: {
          key: period.key,
          calendar: period.calendar,
          from: billedPeriodSpan(period).from,
          to: billedPeriodSpan(period).to,
        },
        currency: organization.currency,
        rows: rows.map((row) => ({ ...row, property: row.property })),
        totals: {
          dueMinor: primary.dueMinor.toString(),
          paidMinor: primary.paidMinor.toString(),
          outstandingMinor: primary.outstandingMinor.toString(),
          leaseCount: rows.length,
        },
        totalsByCurrency: [...totalsByCurrency.entries()]
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([code, bucket]) => ({
            currency: code,
            dueMinor: bucket.dueMinor.toString(),
            paidMinor: bucket.paidMinor.toString(),
            outstandingMinor: bucket.outstandingMinor.toString(),
          })),
      });
    } catch (error) {
      next(error);
    }
  },
);

/** Arrears aging: who owes what, bucketed by how late it is. */
reportsRouter.get(
  '/reports/arrears',
  requirePermission('reports.read'),
  validate({ query: reportQuerySchema.partial() }),
  async (req, res, next) => {
    try {
      const { organizationId, prisma, organization } = await resolveOrganizationScope(req);
      const propertyId = str(req.query.propertyId);
      const now = new Date();

      const charges = await prisma.charge.findMany({
        where: {
          organizationId,
          status: { in: ['open', 'partial'] },
          // `Charge` has no unit relation, so a property filter goes through the lease.
          ...(propertyId ? { lease: { is: { unit: { is: { propertyId } } } } } : {}),
        },
        include: {
          lease: { select: { id: true, billingCalendar: true, unitId: true } },
          tenant: { select: { id: true, fullName: true, phone: true } },
        },
      });

      // Units are looked up in one extra query rather than N per charge.
      const unitIds = [
        ...new Set(charges.map((charge) => charge.lease?.unitId).filter((id): id is string => Boolean(id))),
      ];
      const units = unitIds.length
        ? await prisma.unit.findMany({
            where: { organizationId, id: { in: unitIds } },
            select: { id: true, label: true, property: { select: { id: true, name: true } } },
          })
        : [];
      const unitById = new Map(units.map((unit) => [unit.id, unit]));

      const buckets: Record<string, bigint> = Object.fromEntries(
        AGING_BUCKETS.map((bucket) => [bucket.key, 0n]),
      );
      const byTenant = new Map<
        string,
        {
          tenant: { id: string; fullName: string; phone: string | null } | null;
          unit: { id: string; label: string } | null;
          property: { id: string; name: string } | null;
          leaseId: string;
          buckets: Record<string, bigint>;
          totalMinor: bigint;
          oldestDueDate: Date | null;
        }
      >();

      for (const charge of charges) {
        const outstanding = charge.amountMinor - charge.paidMinor;
        if (outstanding <= 0n) continue;

        const daysLate = Math.floor((now.getTime() - charge.dueDate.getTime()) / (24 * 60 * 60 * 1000));
        const bucket = AGING_BUCKETS.find(
          (candidate) => daysLate >= candidate.from && daysLate <= candidate.to,
        );
        if (!bucket) continue;

        buckets[bucket.key] = (buckets[bucket.key] ?? 0n) + outstanding;

        // Aging is reported per lease; a charge without a lease (only possible for
        // manually created ledger rows) has no tenancy to age against.
        if (!charge.leaseId) continue;
        const key = charge.leaseId;
        const unit = charge.lease?.unitId ? unitById.get(charge.lease.unitId) : undefined;
        const entry = byTenant.get(key) ?? {
          tenant: charge.tenant
            ? { id: charge.tenant.id, fullName: charge.tenant.fullName, phone: charge.tenant.phone }
            : null,
          unit: unit ? { id: unit.id, label: unit.label } : null,
          property: unit?.property ?? null,
          leaseId: charge.leaseId,
          buckets: Object.fromEntries(AGING_BUCKETS.map((b) => [b.key, 0n])),
          totalMinor: 0n,
          oldestDueDate: null,
        };
        entry.buckets[bucket.key] = (entry.buckets[bucket.key] ?? 0n) + outstanding;
        entry.totalMinor += outstanding;
        if (!entry.oldestDueDate || charge.dueDate < entry.oldestDueDate)
          entry.oldestDueDate = charge.dueDate;
        byTenant.set(key, entry);
      }

      const rows = [...byTenant.values()]
        .sort((a, b) => (b.totalMinor > a.totalMinor ? 1 : b.totalMinor < a.totalMinor ? -1 : 0))
        .map((entry) => ({
          ...entry,
          buckets: Object.fromEntries(
            Object.entries(entry.buckets).map(([key, value]) => [key, value.toString()]),
          ),
          totalMinor: entry.totalMinor.toString(),
        }));

      res.json({
        asOf: now,
        currency: organization.currency,
        buckets: AGING_BUCKETS.map((bucket) => ({
          key: bucket.key,
          label: bucket.label,
          totalMinor: (buckets[bucket.key] ?? 0n).toString(),
        })),
        rows,
        totalMinor: rows.reduce((sum, row) => sum + BigInt(row.totalMinor), 0n).toString(),
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * Occupancy by property — and, since the dashboard grew a per-floor view, by
 * floor inside each property.
 *
 * Without a `periodKey` this is the live snapshot (unit status). With one, a
 * unit counts as occupied when a lease overlapped that period — so picking a
 * past month shows what was actually occupied then, and picking a future month
 * shows what is already booked (prepaid cycles included via their leases).
 */
reportsRouter.get('/reports/occupancy', requirePermission('reports.read'), async (req, res, next) => {
  try {
    const { organizationId, prisma, organization } = await resolveOrganizationScope(req);
    const period = periodFromQuery(req.query, (organization.calendar as CalendarKind) ?? 'ethiopian');
    // The sidebar "Property scope" can narrow the report to one property.
    const propertyId = str(req.query.propertyId);

    const properties = await prisma.property.findMany({
      where: { organizationId, deletedAt: null, ...(propertyId ? { id: propertyId } : {}) },
      include: {
        units: {
          where: { deletedAt: null },
          select: { id: true, status: true, floor: true },
          orderBy: [{ floor: 'asc' }, { label: 'asc' }],
        },
      },
      orderBy: { name: 'asc' },
    });

    // Period mode: which units had an active lease covering the period?
    const occupiedUnitIds = new Set<string>();
    if (req.query.periodKey) {
      const window = billedPeriodUtcWindow(period);
      const periodStartUtc = window.from;
      const periodEndUtc = window.to;
      const leases = await prisma.lease.findMany({
        where: {
          organizationId,
          deletedAt: null,
          status: { in: ['active', 'expired', 'terminated'] },
          startDate: { lte: periodEndUtc },
          OR: [{ endDate: null }, { endDate: { gte: periodStartUtc } }],
        },
        select: { unitId: true, status: true, endDate: true, terminatedOn: true },
      });
      for (const lease of leases) {
        // A lease that terminated before the period began does not occupy it.
        const effectiveEnd = lease.endDate ?? (lease.status === 'terminated' ? lease.terminatedOn : null);
        if (effectiveEnd && effectiveEnd < periodStartUtc) continue;
        occupiedUnitIds.add(lease.unitId);
      }
    }

    const rows = properties.map((property) => {
      const total = property.units.length;
      const byStatus: Record<string, number> = {};
      const floorMap = new Map<string, { floor: number | null; total: number; occupied: number; vacant: number }>();
      let occupied = 0;
      for (const unit of property.units) {
        if (!req.query.periodKey) byStatus[unit.status] = (byStatus[unit.status] ?? 0) + 1;
        const unitOccupied =
          req.query.periodKey
            ? occupiedUnitIds.has(unit.id)
            : unit.status === 'occupied' || unit.status === 'notice';
        if (unitOccupied) occupied += 1;
        const floorKey = String(unit.floor ?? '');
        const bucket = floorMap.get(floorKey) ?? { floor: unit.floor ?? null, total: 0, occupied: 0, vacant: 0 };
        bucket.total += 1;
        if (unitOccupied) bucket.occupied += 1;
        else bucket.vacant += 1;
        floorMap.set(floorKey, bucket);
      }
      return {
        propertyId: property.id,
        name: property.name,
        regionCode: property.regionCode,
        totalUnits: total,
        occupiedUnits: occupied,
        vacantUnits: total - occupied,
        occupancyRate: total === 0 ? 0 : Number(((occupied / total) * 100).toFixed(2)),
        byStatus,
        floors: [...floorMap.values()].sort(
          (a, b) => (a.floor ?? -999) - (b.floor ?? -999),
        ),
      };
    });

    const totalUnits = rows.reduce((sum, row) => sum + row.totalUnits, 0);
    const occupiedUnits = rows.reduce((sum, row) => sum + row.occupiedUnits, 0);

    res.json({
      period: period.key,
      calendar: period.calendar,
      rows,
      totals: {
        totalUnits,
        occupiedUnits,
        vacantUnits: totalUnits - occupiedUnits,
        occupancyRate: totalUnits === 0 ? 0 : Number(((occupiedUnits / totalUnits) * 100).toFixed(2)),
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Collections by month, in the calendar the caller asks for.
 *
 * The series runs over **billed** months: twelve per year in both calendars.
 * Pagume (the Ethiopian 13th civil month) is folded onto Nehasse — money that
 * arrived during the Pagume days counts in the Nehasse bar, so the chart is
 * never diluted by an always-empty 13th column.
 */
reportsRouter.get(
  '/reports/collections',
  requirePermission('reports.read'),
  validate({
    query: z.object({
      calendar: z.enum(['ethiopian', 'gregorian']).optional(),
      months: z.coerce.number().int().min(1).max(36).default(12),
      propertyId: uuidSchema.optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const { organizationId, prisma, organization } = await resolveOrganizationScope(req);
      const calendar =
        (str(req.query.calendar) as CalendarKind | undefined) ?? (organization.calendar as CalendarKind);
      const months = Number(req.query.months ?? 12);
      const propertyId = str(req.query.propertyId);

      const payments = await prisma.payment.findMany({
        where: {
          organizationId,
          status: 'succeeded',
          ...(propertyId ? { lease: { is: { unit: { is: { propertyId } } } } } : {}),
        },
        select: { paidAt: true, amountMinor: true, method: true },
      });

      const series = new Map<
        string,
        { period: BillingPeriod; totalMinor: bigint; count: number; byMethod: Record<string, bigint> }
      >();
      const current = billedPeriodForDate(utcDateToCivil(new Date(), calendar));

      // Seed the range so months with no payments still appear as zero.
      // `shiftBilledPeriod` walks the twelve billed months per year, so the
      // series never contains a Pagume key.
      for (let index = months - 1; index >= 0; index -= 1) {
        const period = shiftBilledPeriod(current, -index);
        series.set(period.key, { period, totalMinor: 0n, count: 0, byMethod: {} });
      }

      for (const payment of payments) {
        // A payment made during the Pagume days belongs to the Nehasse period it
        // rides with, not to a 13th column of its own.
        const period = billedPeriodForDate(utcDateToCivil(payment.paidAt, calendar));
        const entry = series.get(period.key);
        if (!entry) continue;
        entry.totalMinor += payment.amountMinor;
        entry.count += 1;
        entry.byMethod[payment.method] = (entry.byMethod[payment.method] ?? 0n) + payment.amountMinor;
      }

      res.json({
        calendar,
        currency: organization.currency,
        rows: [...series.values()].map((entry) => ({
          periodKey: entry.period.key,
          year: entry.period.year,
          month: entry.period.month,
          from: billedPeriodSpan(entry.period).from,
          to: billedPeriodSpan(entry.period).to,
          totalMinor: entry.totalMinor.toString(),
          paymentCount: entry.count,
          byMethod: Object.fromEntries(
            Object.entries(entry.byMethod).map(([method, total]) => [method, total.toString()]),
          ),
        })),
      });
    } catch (error) {
      next(error);
    }
  },
);
