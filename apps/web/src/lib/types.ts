/**
 * Wire types for the API responses the web app consumes.
 *
 * These mirror `apps/api` exactly. Money fields are always `*Minor: string`
 * because the server serialises `BigInt` minor units as decimal strings; parse
 * them with `parseMoneyString` from `@pms/shared` before doing arithmetic.
 */

import type { CalendarKind } from '@pms/calendar';

export interface EthiopianAddress {
  regionCode: string | null;
  cityOrZone: string | null;
  subCity: string | null;
  woreda: string | null;
  kebele: string | null;
  houseNumber: string | null;
  landmark: string | null;
}

export interface Owner {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  managementFeeBps: number | null;
}
export interface Building {
  id: string;
  propertyId: string;
  name: string;
}

export interface Property {
  ownerId: string;
  owner?: { id: string; name: string };
  buildings?: Building[];
  id: string;
  name: string;
  code: string | null;
  type: string;
  status: string;
  regionCode: string | null;
  cityOrZone: string | null;
  subCity: string | null;
  woreda: string | null;
  kebele: string | null;
  houseNumber: string | null;
  landmark: string | null;
  notes: string | null;
  totalFloors: number | null;
  yearBuilt: number | null;
  createdAt: string;
}

export interface Unit {
  buildingId?: string | null;
  building?: Building | null;
  id: string;
  propertyId: string;
  label: string;
  typeLabel?: string | null;
  floor: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  areaSqm: number | null;
  marketRentMinor: string | null;
  currency: string;
  status: string;
  property?: { id: string; name: string };
  /** Present when an active lease occupies the unit; drives the clickable tenant name. */
  leases?: { id: string; tenant: { id: string; fullName: string } }[];
}

export interface Tenant {
  id: string;
  fullName: string;
  phone: string | null;
  altPhone: string | null;
  email: string | null;
  nationality: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  employer: string | null;
  language: string;
  notes: string | null;
  createdAt: string;
  /** Present when staff enabled the OTP portal for this tenant. */
  portalEnabledAt: string | null;
}

export interface LeaseSummary {
  id: string;
  status: string;
  billingCalendar: CalendarKind;
  billingFrequency: string;
  startDate: string;
  endDate: string | null;
  rentAmountMinor: string;
  currency: string;
  dueDayOfMonth: number;
  balanceMinor: string;
  /** Deposit configuration — drives the balance explanation for advance rent. */
  depositType: string;
  depositMonths: number | null;
  depositAmountMinor: string | null;
  unit: { id: string; label: string; property: { id: string; name: string } };
  tenant: { id: string; fullName: string; phone: string | null };
}

export interface LeaseDetail extends Omit<LeaseSummary, 'balanceMinor'> {
  depositAmountMinor: string | null;
  depositType: string;
  gracePeriodDays: number;
  lateFeePercent: number | null;
  escalationPercent: number | null;
  escalationEveryMonths: number | null;
  coTenants?: { tenant: { id: string; fullName: string } }[];
  charges?: Charge[];
}

export interface Charge {
  id: string;
  leaseId: string | null;
  tenantId: string | null;
  unitId: string | null;
  type: string;
  description: string;
  periodKey: string;
  periodCalendar: CalendarKind;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  amountMinor: string;
  paidMinor: string;
  currency: string;
  status: 'open' | 'partial' | 'paid' | 'waived' | 'written_off';
  waiverReason?: string | null;
  /** Included by GET /charges so the table can show who owes for what. */
  tenant?: { id: string; fullName: string } | null;
  lease?: {
    id: string;
    unit: { label: string; property: { id: string; name: string } };
  } | null;
}

export interface Payment {
  id: string;
  leaseId: string | null;
  tenantId: string | null;
  receiptNumber: string | null;
  amountMinor: string;
  currency: string;
  method: string;
  status: string;
  paidAt: string;
  reference: string | null;
  provider: string | null;
  allocations?: { chargeId: string; amountMinor: string }[];
  /** Included by GET /payments so the table can link to the payer. */
  tenant?: { id: string; fullName: string } | null;
}

export interface StatementLine {
  id: string;
  kind: 'charge' | 'payment' | 'waiver' | 'write_off' | 'adjustment' | 'reversal';
  occurredAt: string;
  amountMinor: string;
  currency: string;
  memo: string | null;
  runningBalanceMinor: string;
}

export interface WorkOrderNote {
  id: string;
  authorName: string;
  body: string;
  internal: boolean;
  createdAt: string;
}

export interface WorkOrder {
  id: string;
  ticketNumber: string | null;
  title: string;
  description: string | null;
  category: string | null;
  priority: string;
  status: string;
  reportedAt: string;
  scheduledFor: string | null;
  completedAt: string | null;
  estimatedCostMinor: string | null;
  actualCostMinor: string | null;
  /** Free text — who actually does/did the work. */
  maintainerName: string | null;
  currency: string;
  property?: { id: string; name: string };
  unit?: { id: string; label: string } | null;
  vendor?: { id: string; name: string } | null;
  tenant?: { id: string; fullName: string; phone?: string | null } | null;
  notes?: WorkOrderNote[];
}

export interface Vendor {
  id: string;
  name: string;
  category: string | null;
  phone: string | null;
  email: string | null;
  tinNumber: string | null;
  isActive: boolean;
}

export interface Document {
  id: string;
  category: string;
  title: string | null;
  mimeType: string;
  sizeBytes: number;
  propertyId: string | null;
  leaseId: string | null;
  tenantId: string | null;
  createdAt: string;
}

export interface Notification {
  id: string;
  templateKey: string;
  channel: string;
  recipientPhone: string | null;
  recipientEmail: string | null;
  language: string;
  status: string;
  error: string | null;
  sentAt: string | null;
  createdAt: string;
}

export interface Summary {
  organization: { currency: string; calendar: CalendarKind; language: string };
  portfolio: {
    properties: number;
    units: number;
    occupiedUnits: number;
    vacantUnits: number;
    occupancyRate: number;
    tenants: number;
    activeLeases: number;
    openWorkOrders: number;
  };
  period: { key: string; calendar: CalendarKind; from: string; to: string };
  money: {
    currency: string;
    expectedMinor: string;
    collectedMinor: string;
    collectionRate: number | null;
    arrearsMinor: string;
    chargesRaised: number;
    /** Billed amount per charge status (org currency) — the by-status donut. */
    chargesByStatus: { openMinor: string; partialMinor: string; paidMinor: string };
    paymentsRecorded: number;
  };
}

export interface RentRollRow {
  leaseId: string;
  property: { id: string; name: string; regionCode: string | null };
  unit: { id: string; label: string };
  tenant: { id: string; fullName: string; phone: string | null };
  billingCalendar: CalendarKind;
  rentAmountMinor: string;
  currency: string;
  dueDayOfMonth: number;
  period: { key: string; calendar: CalendarKind };
  periodDueMinor: string;
  periodPaidMinor: string;
  outstandingMinor: string;
  creditMinor: string;
  periodCharged: boolean;
}

export interface RentRoll {
  period: {
    key: string;
    calendar: CalendarKind;
    from: { year: number; month: number; day: number };
    to: { year: number; month: number; day: number };
  };
  currency: string;
  rows: RentRollRow[];
  totals: { dueMinor: string; paidMinor: string; outstandingMinor: string; leaseCount: number };
}

export interface ArrearsRow {
  tenant: { id: string; fullName: string; phone: string | null } | null;
  unit: { id: string; label: string } | null;
  property: { id: string; name: string } | null;
  leaseId: string;
  buckets: Record<string, string>;
  totalMinor: string;
  oldestDueDate: string | null;
}

export interface Arrears {
  asOf: string;
  currency: string;
  buckets: { key: string; label: string; totalMinor: string }[];
  rows: ArrearsRow[];
  totalMinor: string;
}

export interface OccupancyRow {
  propertyId: string;
  name: string;
  regionCode: string | null;
  totalUnits: number;
  occupiedUnits: number;
  vacantUnits: number;
  occupancyRate: number;
  byStatus: Record<string, number>;
  /** Per-floor breakdown for the selected period; units without a floor are grouped under null. */
  floors?: { floor: number | null; total: number; occupied: number; vacant: number }[];
}

export interface CollectionRow {
  periodKey: string;
  year: number;
  month: number;
  from: { year: number; month: number; day: number };
  to: { year: number; month: number; day: number };
  totalMinor: string;
  paymentCount: number;
  byMethod: Record<string, string>;
}

/** A membership row, as `GET /api/v1/organizations/members` returns it. */
export interface Member {
  id: string;
  userId: string;
  email: string;
  fullName: string;
  role: string;
  status: string;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface TenantIdType {
  id: string;
  code: string;
  label: string;
  organizationId: string | null;
  isActive: boolean;
}

export interface TranslationRow {
  key: string;
  english: string;
  current: string;
  language: string;
  status: 'machine_draft' | 'unreviewed' | 'reviewed' | 'missing';
  source: string;
  /** True when a platform-wide override supplies `current` (was mis-typed as
   *  `overridden` before — the API sends `hasOverride`, so the old field was
   *  always undefined and the badge never rendered). */
  hasOverride: boolean;
}

/** One still-open charge behind the tenant's due balance (overview breakdown). */
export interface PortalDueLine {
  periodKey: string | null;
  periodCalendar: string | null;
  type: string;
  dueDate: string;
  outstandingMinor: string;
}

/** What a signed-in tenant sees on their portal page. */
export interface PortalMe {
  tenant: {
    id: string;
    fullName: string;
    phone: string | null;
    language: string;
  };
  leases: {
    id: string;
    status: string;
    unit: string;
    property: string;
    rentAmountMinor: string;
    currency: string;
    startDate: string;
  }[];
  /** Sum of pending + overdue charges, minor units as a decimal string. */
  dueMinor: string;
  /** Credit from earlier overpayments, minor units as a decimal string. */
  creditMinor?: string;
  currency?: string;
  /**
   * What the balance is made of — one line per still-open charge, oldest
   * first, capped (the statement page has every line). Empty when paid up.
   */
  dueBreakdown?: PortalDueLine[];
  /** Total still-open charges; larger than dueBreakdown.length means more. */
  dueBreakdownTotal?: number;
}

/** One line of the tenant's rent account (their statement). */
export interface PortalCharge {
  id: string;
  type: string;
  description: string | null;
  periodKey: string | null;
  periodCalendar: string | null;
  dueDate: string;
  amountMinor: string;
  paidMinor: string;
  status: string;
  currency: string;
}

/** A payment the tenant made, visible in their payment history. */
export interface PortalPayment {
  id: string;
  amountMinor: string;
  currency: string;
  method: string;
  status: string;
  paidAt: string;
  reference: string | null;
  receiptNumber: string | null;
  notes: string | null;
}

/**
 * The newest still-pending payment attempt, when one exists. It rides along
 * with the history so the portal can offer "check payment status" — the
 * completion path when the provider could not redirect the tenant back
 * (Chapa rejects http origins, so dev checkouts get no auto-return).
 */
export interface PortalPendingPayment {
  id: string;
  providerRef: string;
  provider: string;
  amountMinor: string;
  currency: string;
  paidAt: string;
  reference: string | null;
}

/** An in-app notice: the client translates templateKey with payload values. */
export interface PortalNotice {
  id: string;
  templateKey: string;
  /** Free-form ICU values; staff-sent rows nest them under `values`. */
  payload: Record<string, unknown>;
  createdAt: string;
  status: string;
}

/** A staff-posted announcement (the Notices screen); shown with an optional image. */
export interface PortalAnnouncement {
  id: string;
  title: string | null;
  body: string;
  propertyId: string | null;
  /** Same-origin URL for the attached image, ready for <img src>; null when none. */
  imageUrl: string | null;
  publishedAt: string;
  authorName: string | null;
}

/** Staff-side view of a posted notice (the admin Notices screen). */
export interface Notice {
  id: string;
  title: string | null;
  body: string;
  propertyId: string | null;
  property?: { id: string; name: string } | null;
  audience: 'tenants' | 'staff' | 'all';
  imageDocumentId: string | null;
  publishedAt: string;
  authorName: string | null;
}

/** A lease paper or receipt the tenant can open from the portal. */
export interface PortalDocument {
  id: string;
  category: string;
  title: string | null;
  mimeType: string;
  sizeBytes: string;
  property: string | null;
  unit: string | null;
  createdAt: string;
}

/** One row of the audit trail (actor and snapshots already redacted server-side). */
export interface AuditLogEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actor: { id: string; email: string; fullName: string } | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  ipAddress: string | null;
  requestId: string | null;
  createdAt: string;
}

/** A portal payment attempt: pending until the provider confirms it. */
export interface PortalPaymentIntent {
  paymentId: string;
  provider: string;
  providerRef: string;
  redirectUrl?: string;
  amountMinor: string;
  currency: string;
  status: string;
}

export interface PortalCompletedPayment {
  paymentId: string;
  receiptNumber: string;
  amountMinor: string;
  currency: string;
  allocatedMinor: string;
  unallocatedMinor: string;
  allocations: { chargeId: string; amountMinor: string }[];
  status: string;
}

/** A tenant-submitted proof of payment awaiting staff review. */
export interface PaymentProof {
  id: string;
  organizationId: string;
  tenantId: string;
  leaseId: string | null;
  documentId: string;
  amountMinor: string;
  currency: string;
  method: string;
  reference: string | null;
  notes: string | null;
  status: string;
  /** Amount staff actually received on approval; null until approved. */
  approvedAmountMinor: string | null;
  reviewedAt: string | null;
  reviewNotes: string | null;
  paymentId: string | null;
  createdAt: string;
  tenant?: { id: string; fullName: string; phone: string | null };
  document?: { id: string; filename: string; mimeType: string; sizeBytes: number };
}

// ---------------------------------------------------------------------------
// Platform console (SaaS operator) + tenant detail
// ---------------------------------------------------------------------------

export interface Subscription {
  id: string;
  organizationId: string;
  plan: string;
  status: string;
  unitLimit: number | null;
  priceMonthlyMinor: string | null;
  currency: string;
  periodStart: string;
  periodEnd: string | null;
  notes: string | null;
  updatedAt: string;
}

export interface PlatformStats {
  organizations: { total: number; byStatus: Record<string, number>; newLast30Days: number };
  subscriptions: { byPlanAndStatus: Record<string, number> };
  portfolio: { units: number; tenants: number; activeLeases: number };
  mrrMinor: string;
}

export interface PlatformOrg {
  id: string;
  name: string;
  slug: string;
  status: string;
  currency: string;
  calendar: string;
  language: string;
  portfolioMode: string;
  createdAt: string;
  subscription: Subscription | null;
  counts: { members: number; units: number; tenants: number; leases: number; properties: number };
}

export interface PlatformOrgDetail extends PlatformOrg {
  members: { id: string; role: string; status: string; email: string; fullName: string; lastLoginAt: string | null }[];
  recentPayments: { id: string; amountMinor: string; currency: string; method: string; status: string; paidAt: string }[];
  recentAudit: { id: string; action: string; entityType: string; createdAt: string }[];
}

/** GET /tenants/:id — the person behind every clickable tenant name. */
export interface TenantDetail {
  tenant: Tenant;
  leases: {
    id: string;
    status: string;
    startDate: string;
    endDate: string | null;
    rentAmountMinor: string;
    currency: string;
    dueDayOfMonth: number;
    billingCalendar: CalendarKind;
    unit: { id: string; label: string; property: { id: string; name: string } };
  }[];
  openCharges: {
    id: string;
    type: string;
    description: string | null;
    periodKey: string | null;
    dueDate: string;
    amountMinor: string;
    paidMinor: string;
    currency: string;
    status: string;
    leaseId: string | null;
  }[];
  payments: {
    id: string;
    receiptNumber: string | null;
    amountMinor: string;
    currency: string;
    method: string;
    status: string;
    paidAt: string;
  }[];
}
