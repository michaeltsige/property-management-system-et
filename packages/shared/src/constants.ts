/**
 * Domain constants.
 *
 * NOTE ON CONFIGURABILITY: the brief requires Ethiopian tax, legal and
 * administrative data to be *configurable data, not hardcoded logic*.
 * Everything in this file is therefore a **seed default** that the database can
 * override per organization (see `OrganizationSetting`). Code must read the
 * organisation's configuration, never these constants directly, when it makes a
 * financial decision.
 *
 * Items marked `NEEDS HUMAN VERIFICATION` are placeholders for an Ethiopian
 * accountant/lawyer; see docs/DECISIONS.md.
 */

// ---------------------------------------------------------------------------
// Roles and access
// ---------------------------------------------------------------------------

export const ROLES = ['owner_admin', 'manager', 'tenant'] as const;
export type Role = (typeof ROLES)[number];

/**
 * Exactly three roles (owner decision): the owner/admin who runs the
 * organization, the property managers they invite, and the tenants who use the
 * portal. Roles are not transferable — a tenant can never become staff and
 * vice versa — so the product has no role-change surface; a member's role is
 * fixed when their account is created.
 */
/** Organization lifecycle. */
export const ORG_STATUSES = ['active', 'suspended', 'closed'] as const;
export type OrgStatus = (typeof ORG_STATUSES)[number];

/**
 * Platform billing plans (SaaS layer: what the landlord pays US, not what the
 * tenant pays the landlord).
 *
 * Pricing model: **per unit, tiered by plan** — the industry convention for
 * property-management SaaS (Buildium, AppFolio, TenantCloud). Units are stable
 * and countable, while tenants churn with leases, so per-tenant billing would
 * both punish high-turnover landlords and tempt owners to under-register
 * occupants. `unitLimit` is enforced on unit creation; `null` = unlimited.
 *
 * Prices are ETB minor units per month and are *suggested defaults* — the
 * platform admin sets the real price on each subscription row.
 */
export const PLANS = ['trial', 'starter', 'growth', 'scale'] as const;
export type PlanId = (typeof PLANS)[number];

export const SUBSCRIPTION_STATUSES = ['trialing', 'active', 'past_due', 'cancelled'] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export interface PlanDefinition {
  /** Max units allowed; null = unlimited. Enforced when a unit is created. */
  unitLimit: number | null;
  /** Suggested monthly price in ETB minor units (1 ETB = 100 minor). */
  suggestedMonthlyMinor: number;
  label: string;
}

export const PLAN_DEFS: Record<PlanId, PlanDefinition> = {
  trial: { unitLimit: 10, suggestedMonthlyMinor: 0, label: 'Trial' },
  starter: { unitLimit: 50, suggestedMonthlyMinor: 150_000, label: 'Starter' },
  growth: { unitLimit: 200, suggestedMonthlyMinor: 400_000, label: 'Growth' },
  scale: { unitLimit: null, suggestedMonthlyMinor: 900_000, label: 'Scale' },
};

export const MEMBERSHIP_STATUSES = ['invited', 'active', 'disabled'] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

/**
 * Addresses the platform keeps for itself on the public root domain.
 *
 * Each subscribing organization gets a workspace of its own at
 * `slug.ROOT_DOMAIN` (see `Organization.slug`), so these labels can never be
 * handed out: `api.ROOT_DOMAIN` is the API host, `www` is the marketing page,
 * `admin.ROOT_DOMAIN` is the platform console's own door (ADR-0044 — the app
 * routes it, never an organization), `portal`/`login`/`status` would read as
 * platform pages, and mail/DNS labels (`smtp`, `ns1`, …) collide with
 * infrastructure. Signup validation rejects a reserved choice outright; slug
 * auto-generation skips past reserved candidates the same way it skips taken
 * ones.
 */
export const RESERVED_ORG_SLUGS = [
  'admin',
  'api',
  'app',
  'auth',
  'billing',
  'blog',
  'cdn',
  'console',
  'dashboard',
  'demo',
  'dev',
  'docs',
  'help',
  'imap',
  'login',
  'mail',
  'manage',
  'media',
  'ns1',
  'ns2',
  'operator',
  'pay',
  'payment',
  'payments',
  'platform',
  'pop',
  'portal',
  'register',
  'root',
  'signup',
  'smtp',
  'staging',
  'static',
  'status',
  'support',
  'test',
  'www',
] as const;

/** Is this workspace address one the platform reserves for itself? */
export function isReservedOrgSlug(slug: string): boolean {
  return (RESERVED_ORG_SLUGS as readonly string[]).includes(slug.toLowerCase());
}

// ---------------------------------------------------------------------------
// Properties, units, leases
// ---------------------------------------------------------------------------

export const PROPERTY_TYPES = [
  'residential_building',
  'apartment_block',
  'single_family',
  'commercial_building',
  'office',
  'retail_shop',
  'warehouse',
  'mixed_use',
  'land',
] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];

export const UNIT_STATUSES = ['vacant', 'occupied', 'notice', 'turnover', 'unavailable'] as const;
export type UnitStatus = (typeof UNIT_STATUSES)[number];

export const LEASE_STATUSES = ['draft', 'pending', 'active', 'expired', 'terminated', 'cancelled'] as const;
export type LeaseStatus = (typeof LEASE_STATUSES)[number];

/**
 * How rent is charged for a lease.
 * - `monthly`      : one charge per month of the billing calendar
 * - `quarterly`    : one charge every three months
 * - `semi_annual`  : every six months
 * - `annual`       : once per calendar year
 * - `custom`       : explicit schedule entered by the manager
 */
export const BILLING_FREQUENCIES = ['monthly', 'quarterly', 'semi_annual', 'annual', 'custom'] as const;
export type BillingFrequency = (typeof BILLING_FREQUENCIES)[number];

export const DEPOSIT_TYPES = ['none', 'fixed', 'months_of_rent'] as const;
export type DepositType = (typeof DEPOSIT_TYPES)[number];

export const RENT_DUE_DAY_MAX = 30; // no month in either calendar has 31 days for rent purposes

// ---------------------------------------------------------------------------
// Money: charges, payments, ledger
// ---------------------------------------------------------------------------

export const CHARGE_TYPES = [
  'rent',
  'deposit',
  'utility_water',
  'utility_electric',
  'utility_gas',
  'service_charge',
  'parking',
  'late_fee',
  'tax',
  'adjustment',
  'other',
] as const;
export type ChargeType = (typeof CHARGE_TYPES)[number];

export const CHARGE_STATUSES = ['open', 'partial', 'paid', 'waived', 'written_off'] as const;
export type ChargeStatus = (typeof CHARGE_STATUSES)[number];

/**
 * Payment methods. `manual` methods are recorded by staff; the others run through
 * a payment provider adapter (see apps/api/src/payments). `mock` is the
 * development/demo adapter: it marks payments that were simulated end to end.
 */
export const PAYMENT_METHODS = [
  'cash',
  'bank_transfer',
  'cheque',
  'telebirr',
  'chapa',
  'cbe_birr',
  'amole',
  'mock',
  'other',
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const MANUAL_PAYMENT_METHODS: readonly PaymentMethod[] = ['cash', 'bank_transfer', 'cheque', 'other'];

export const PAYMENT_STATUSES = ['pending', 'succeeded', 'failed', 'reversed', 'refunded'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/**
 * Payment gateway providers an organization can configure (Organization →
 * Payment gateway). `mock` is the demo: a simulated checkout that moves no real
 * money, used until the organization's business license + merchant credentials
 * for a real gateway (Telebirr, Chapa) exist. The structure never changes —
 * switching provider later is a settings edit, not a code change.
 */
export const PAYMENT_GATEWAY_PROVIDERS = ['mock', 'telebirr', 'chapa'] as const;
export type PaymentGatewayProvider = (typeof PAYMENT_GATEWAY_PROVIDERS)[number];

export const PAYMENT_GATEWAY_MODES = ['test', 'live'] as const;
export type PaymentGatewayMode = (typeof PAYMENT_GATEWAY_MODES)[number];

/**
 * Credential fields per provider. Shared so the API validates exactly what the
 * web form renders. `secret` fields are masked in every API response (only a
 * `••••last4` hint comes back); `i18nKey` is the catalog key for the label.
 *
 * Chapa: test mode (the built-in sandbox simulation) needs no credentials at
 * all; live mode needs the secret key. The webhook secret is optional —
 * payments verify on return without it, and unsigned webhook events are
 * rejected by the ingest route instead of trusted.
 */
export interface GatewayCredentialField {
  key: string;
  i18nKey: string;
  secret: boolean;
  required: boolean;
}

export const PAYMENT_GATEWAY_CREDENTIAL_FIELDS: Record<
  PaymentGatewayProvider,
  readonly GatewayCredentialField[]
> = {
  mock: [],
  telebirr: [
    { key: 'appId', i18nKey: 'org.gateway_field_app_id', secret: false, required: true },
    { key: 'shortCode', i18nKey: 'org.gateway_field_short_code', secret: false, required: true },
    { key: 'appKey', i18nKey: 'org.gateway_field_app_key', secret: true, required: true },
    { key: 'publicKey', i18nKey: 'org.gateway_field_public_key', secret: true, required: true },
    { key: 'privateKey', i18nKey: 'org.gateway_field_private_key', secret: true, required: true },
  ],
  chapa: [
    { key: 'secretKey', i18nKey: 'org.gateway_field_secret_key', secret: true, required: true },
    { key: 'webhookSecret', i18nKey: 'org.gateway_field_webhook_secret', secret: true, required: false },
  ],
};

/** The setting row (OrganizationSetting key `payment_gateway`) is excluded from generic settings reads. */
export const PAYMENT_GATEWAY_SETTING_KEY = 'payment_gateway';

/** Review states of a tenant-submitted proof of payment. */
export const PAYMENT_PROOF_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type PaymentProofStatus = (typeof PAYMENT_PROOF_STATUSES)[number];

/** Ledger entry kinds. The ledger is append-only; corrections are reversals. */
export const LEDGER_ENTRY_KINDS = [
  'charge',
  'payment',
  'waiver',
  'write_off',
  'reversal',
  'adjustment',
] as const;
export type LedgerEntryKind = (typeof LEDGER_ENTRY_KINDS)[number];

// ---------------------------------------------------------------------------
// Maintenance
// ---------------------------------------------------------------------------

export const WORK_ORDER_STATUSES = [
  'open',
  'assigned',
  'in_progress',
  'on_hold',
  'completed',
  'cancelled',
] as const;
export type WorkOrderStatus = (typeof WORK_ORDER_STATUSES)[number];

export const WORK_ORDER_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export type WorkOrderPriority = (typeof WORK_ORDER_PRIORITIES)[number];

export const WORK_ORDER_CATEGORIES = [
  'plumbing',
  'electrical',
  'hvac',
  'masonry',
  'carpentry',
  'painting',
  'cleaning',
  'security',
  'generator',
  'water_pump',
  'other',
] as const;

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------

export const DOCUMENT_CATEGORIES = [
  'lease_agreement',
  'id_document',
  'payment_receipt',
  'payment_proof',
  'invoice',
  'inspection_report',
  'maintenance_photo',
  'utility_bill',
  'tax_document',
  'other',
] as const;

/** One document category (the flat storage-level list). */
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

/**
 * Presentation-only grouping for the documents screen: the ten categories in
 * one flat list are impossible to scan, so the UI shows six named groups.
 * Storage and the API keep using the flat `DOCUMENT_CATEGORIES`.
 */
export const DOCUMENT_CATEGORY_GROUPS = [
  { key: 'tenant_data', categories: ['id_document'] },
  { key: 'lease_agreements', categories: ['lease_agreement'] },
  { key: 'payments', categories: ['payment_proof', 'payment_receipt', 'invoice'] },
  { key: 'maintenance', categories: ['inspection_report', 'maintenance_photo'] },
  { key: 'tax_utilities', categories: ['utility_bill', 'tax_document'] },
  { key: 'other', categories: ['other'] },
] as const;

export type DocumentCategoryGroupKey = (typeof DOCUMENT_CATEGORY_GROUPS)[number]['key'];

/**
 * Upload allowlist. Office documents (Word/Excel) were removed deliberately:
 * their formats can carry active content (macros) and are pointless for
 * photos-of-documents workflows — every phone camera already produces JPEG/HEIC
 * (converted client-side) and scans produce PDF. Each type is additionally
 * verified by magic bytes server-side; the browser-declared MIME type is a hint,
 * never the decision.
 */
export const ALLOWED_UPLOAD_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const DEFAULT_MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

/** Audience of an organization notice (who should see it). */
export const NOTICE_AUDIENCES = ['tenants', 'staff', 'all'] as const;
export type NoticeAudience = (typeof NOTICE_AUDIENCES)[number];

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export const NOTIFICATION_CHANNELS = ['in_app', 'sms', 'email'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_TEMPLATE_KEYS = [
  'notification.rent_due_soon',
  'notification.rent_overdue',
  'notification.payment_received',
  'notification.lease_expiring',
  'notification.lease_renewed',
  'notification.work_order_created',
  'notification.work_order_completed',
  'notification.work_order_cancelled',
  'notification.invite_user',
  'notification.password_reset',
] as const;

// ---------------------------------------------------------------------------
// Tenant identification (configurable per organization)
// ---------------------------------------------------------------------------

/** Seeded ID types; organisations may add their own in `TenantIdType`. */
export const TENANT_ID_TYPES = [
  'kebele_id',
  'national_id_fayda',
  'passport',
  'drivers_license',
  'employee_id',
  'business_license_tin',
  'refugee_id',
  'other',
] as const;
export type TenantIdType = (typeof TENANT_ID_TYPES)[number];

// ---------------------------------------------------------------------------
// Ethiopian administrative structure (seed data, overridable in the database)
// ---------------------------------------------------------------------------

/**
 * Regions and chartered cities. Ethiopia reorganised its regions in 2023
 * (Central Ethiopia, South Ethiopia, South West Ethiopia Peoples'), so these are
 * seed rows in `Region`, not an enum the code depends on.
 */
export const ETHIOPIAN_REGIONS = [
  { code: 'AA', name: 'Addis Ababa', nameAm: 'አዲስ አበባ', type: 'city_administration' },
  { code: 'DD', name: 'Dire Dawa', nameAm: 'ድሬ ዳዋ', type: 'city_administration' },
  { code: 'AF', name: 'Afar', nameAm: 'አፋር', type: 'region' },
  { code: 'AM', name: 'Amhara', nameAm: 'አማራ', type: 'region' },
  { code: 'BG', name: 'Benishangul-Gumuz', nameAm: 'በንሻንጉል ጉሙዝ', type: 'region' },
  { code: 'CE', name: 'Central Ethiopia', nameAm: 'ማዕከላዊ ኢትዮጵያ', type: 'region' },
  { code: 'GA', name: 'Gambella', nameAm: 'ጋምቤላ', type: 'region' },
  { code: 'HA', name: 'Harari', nameAm: 'ሐረሪ', type: 'region' },
  { code: 'OR', name: 'Oromia', nameAm: 'ኦሮሚያ', type: 'region' },
  { code: 'SI', name: 'Sidama', nameAm: 'ሲዳማ', type: 'region' },
  { code: 'SO', name: 'Somali', nameAm: 'ሶማሌ', type: 'region' },
  { code: 'SE', name: 'South Ethiopia', nameAm: 'ደቡብ ኢትዮጵያ', type: 'region' },
  { code: 'SW', name: 'South West Ethiopia Peoples', nameAm: 'ደቡብ ምዕራብ ኢትዮጵያ ሕዝቦች', type: 'region' },
  { code: 'TI', name: 'Tigray', nameAm: 'ትግራይ', type: 'region' },
] as const;

// ---------------------------------------------------------------------------
// Tax and legal configuration defaults
// ---------------------------------------------------------------------------

/**
 * Shape of the organisation's tax configuration. `code` matches a
 * `TaxRule` row so that a rate change is a data change with an effective date,
 * not a deployment.
 *
 * NEEDS HUMAN VERIFICATION (Ethiopian accountant / lawyer):
 *  - VAT rate and which charges are VAT-able (residential vs commercial rent);
 *  - rental-income tax treatment for individuals vs companies, and whether the
 *    landlord or the property manager files;
 *  - stamp duty on lease agreements;
 *  - late-fee caps and notice periods allowed under lease law;
 *  - withholding obligations when a tenant is a business.
 */
export const TAX_RULE_CODES = [
  'vat',
  'rental_income_tax_individual',
  'rental_income_tax_company',
  'stamp_duty',
  'withholding_rent',
] as const;
export type TaxRuleCode = (typeof TAX_RULE_CODES)[number];

export interface UnverifiedTaxDefaults {
  readonly [code: string]: {
    /** Rate as a percentage, stored with an effective date in the database. */
    readonly ratePercent: number | null;
    /** Bracket definitions, if the tax is progressive. */
    readonly brackets?: readonly { readonly upToMinor: number | null; readonly ratePercent: number }[];
    /** Populated by the accountant. `null` means "must be configured before use". */
    readonly verified: boolean;
    readonly note: string;
  };
}

export const UNVERIFIED_TAX_DEFAULTS: UnverifiedTaxDefaults = {
  vat: {
    ratePercent: 15,
    verified: false,
    note: 'NEEDS HUMAN VERIFICATION: commonly cited Ethiopian VAT rate is 15%. Confirm current rate, and whether the organisation charges VAT on commercial rent, with an accountant before enabling.',
  },
  rental_income_tax_individual: {
    ratePercent: null,
    brackets: [],
    verified: false,
    note: 'NEEDS HUMAN VERIFICATION: rental income tax for individuals is bracket-based under federal law but the current schedule must be confirmed and entered by an accountant. Do not compute this value automatically.',
  },
  rental_income_tax_company: {
    ratePercent: null,
    verified: false,
    note: 'NEEDS HUMAN VERIFICATION: corporate rental income treatment must be confirmed with an accountant.',
  },
  stamp_duty: {
    ratePercent: null,
    verified: false,
    note: 'NEEDS HUMAN VERIFICATION: stamp duty applies to lease agreements; the current rate and base must be confirmed.',
  },
  withholding_rent: {
    ratePercent: null,
    verified: false,
    note: 'NEEDS HUMAN VERIFICATION: withholding obligations when the tenant is a business entity.',
  },
};

/** Default operational settings an organization starts with (all editable). */
export const DEFAULT_ORG_SETTINGS = {
  currency: 'ETB',
  defaultCalendar: 'ethiopian' as 'ethiopian' | 'gregorian',
  defaultLanguage: 'en' as 'en' | 'am' | 'om' | 'ti',
  /** The calendar rent is billed in. Organization-level decision; leases inherit it. */
  defaultBillingCalendar: 'ethiopian' as 'ethiopian' | 'gregorian',
  lateFeeEnabled: false,
  lateFeeType: 'percent' as 'percent' | 'fixed',
  lateFeePercent: 0,
  lateFeeFixedMinor: 0,
  gracePeriodDays: 0,
  rentDueDay: 5,
  remindersEnabled: true,
  reminderDaysBefore: 3,
  overdueRemindersEnabled: true,
  overdueReminderEveryDays: 7,
  idDocumentRetentionMonths: 24,
} as const;
