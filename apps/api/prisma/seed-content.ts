/**
 * Content seed — the operator organization's starter portfolio.
 *
 * Where `seed.ts` builds the reusable demo tenant (`bole-demo`, all-flagged
 * fake names, DemoPass123) and `seed-prod.ts` mints the operator *accounts*,
 * this seed fills the operator's own organization ("Rentalo HQ" by default)
 * with a realistic Addis Ababa portfolio: five properties across Bole,
 * Kazanchis, Old Airport, Gerji and Saris, ~26 units, ~24 tenants, leases in
 * the Ethiopian billing calendar with a thirteen-period backfill of charges
 * and payments (reliable payers, a late payer, partial payers, one tenant in
 * arrears), vendors, work orders, notices and portal enrolments — so the live
 * PMS opens on a portfolio that looks run, not installed.
 *
 * All names, phone numbers, employers and ID numbers are synthetic; amounts
 * are plausible 2026 Addis market rates, not appraisals.
 *
 * Runs automatically from the deploy pipeline (deploy/README.md §3b) and is
 * safe there because it never creates credentials and never prints secrets:
 * accounts still come from `seed-prod.ts` (README §3a) or the signup flow.
 *
 * Idempotency is structural, not flag-based:
 *  - Phase A (the portfolio itself) runs in ONE transaction guarded by
 *    "organization has no properties yet" — a rolled-back run leaves nothing
 *    behind, an organization with real content is never touched.
 *  - Phase B (charges, payments, enrolments, notifications) re-derives its
 *    anchors from the database on every run: the seed's leases are recognised
 *    by their `RHQ-` reference prefix, rent charges are idempotent through the
 *    (lease, period, type) unique key, and every payment carries a
 *    deterministic reference so a run that died halfway resumes exactly where
 *    it stopped instead of double-crediting anyone.
 *  - Nothing is ever updated or deleted outside rows this seed created.
 *
 * Environment (same org identity knobs as seed-prod.ts):
 *   SEED_OWNER_ORG_NAME           operator organization name (default "Rentalo HQ")
 *   SEED_OWNER_ORG_SLUG           operator organization slug (default: derived)
 *   SEED_PLATFORM_ADMIN_EMAILS    operator accounts to attach as owners
 *                                 (default: the two operator addresses)
 *   SEED_SKIP_CONTENT=1           skip entirely (checked by the deploy step)
 */

import { PrismaClient, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';

import { enrollTenantPortal } from '../src/services/portal.js';
import { postLedgerEntry } from '../src/services/ledger.js';
import { recordAudit } from '../src/services/audit.js';
import {
  civilToUtcDate,
  parsePeriodKey,
  periodForDate,
  periodStart,
  shiftBilledPeriod,
  shiftPeriod,
  utcDateToCivil,
} from '@pms/calendar';
import { DEFAULT_ORG_SETTINGS, ETHIOPIAN_REGIONS, PLAN_DEFS, UNVERIFIED_TAX_DEFAULTS } from '@pms/shared';

import { encryptField, hashPassword, lastFour } from '../src/lib/crypto.js';
import { generateCharges } from '../src/services/charges.js';
import { recordPayment } from '../src/services/payments.js';

const prisma = new PrismaClient();

const DEFAULT_ADMIN_EMAILS = ['michaeltsige11@gmail.com', 'michaeltsige1@gmail.com'];
const REF_PREFIX = 'RHQ'; // reserved: everything this seed creates is recognisable by it

function parseAdminEmails(): string[] {
  const raw =
    process.env.SEED_PLATFORM_ADMIN_EMAILS ??
    process.env.PLATFORM_ADMIN_EMAILS ??
    DEFAULT_ADMIN_EMAILS.join(',');
  const emails = raw
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email.includes('@'));
  return emails.length > 0 ? emails : [...DEFAULT_ADMIN_EMAILS];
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

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

/** ETB major units -> BigInt minor units (santim). */
function minor(etbMajor: number): bigint {
  return BigInt(Math.round(etbMajor * 100));
}

function etb(amountMinor: bigint | number): string {
  return `ETB ${(Number(amountMinor) / 100).toLocaleString('en-US')}`;
}

// ---------------------------------------------------------------------------
// Declarative portfolio — Phase A writes it, Phase B re-reads it from the DB.
// ---------------------------------------------------------------------------

type UnitSpec = {
  label: string;
  floor: number;
  typeLabel: string;
  areaSqm: number;
  rentEtb: number;
  bedrooms?: number;
  bathrooms?: number;
  status?: string; // default 'occupied' — statuses that tell a story set it explicitly
};

type PropertySpec = {
  code: string;
  name: string;
  type: string;
  subCity: string;
  woreda: string;
  kebele?: string;
  houseNumber?: string;
  street?: string;
  landmark: string;
  yearBuilt: number;
  totalFloors: number;
  notes?: string;
  buildings?: { name: string; units: UnitSpec[] }[];
  units?: UnitSpec[];
};

const PROPERTIES: PropertySpec[] = [
  {
    code: 'MH-01',
    name: 'Medhanialem Heights',
    type: 'apartment_block',
    subCity: 'Bole',
    woreda: '03',
    kebele: '05',
    houseNumber: '412',
    street: 'Medhanialem Street',
    landmark: 'Behind Medhanialem Church, two doors from the mall',
    yearBuilt: 2021,
    totalFloors: 4,
    notes: 'Compound borehole tops up the municipal supply; standby generator covers common areas.',
    units: [
      { label: '101', floor: 1, typeLabel: '1BR', areaSqm: 55, rentEtb: 18_500, bedrooms: 1, bathrooms: 1 },
      { label: '102', floor: 1, typeLabel: '2BR', areaSqm: 85, rentEtb: 27_500, bedrooms: 2, bathrooms: 1 },
      { label: '103', floor: 1, typeLabel: '2BR', areaSqm: 82, rentEtb: 26_000, bedrooms: 2, bathrooms: 1 },
      { label: '201', floor: 2, typeLabel: '3BR', areaSqm: 120, rentEtb: 42_000, bedrooms: 3, bathrooms: 2 },
      { label: '202', floor: 2, typeLabel: '2BR', areaSqm: 88, rentEtb: 28_500, bedrooms: 2, bathrooms: 1 },
      { label: '203', floor: 2, typeLabel: '1BR', areaSqm: 58, rentEtb: 19_500, bedrooms: 1, bathrooms: 1 },
      { label: '301', floor: 3, typeLabel: '2BR', areaSqm: 90, rentEtb: 29_000, bedrooms: 2, bathrooms: 1 },
      { label: '302', floor: 3, typeLabel: '2BR', areaSqm: 84, rentEtb: 27_000, bedrooms: 2, bathrooms: 1 },
      { label: '303', floor: 3, typeLabel: '3BR', areaSqm: 118, rentEtb: 41_000, bedrooms: 3, bathrooms: 2, status: 'turnover' },
    ],
  },
  {
    code: 'KC-02',
    name: 'Kazanchis Court',
    type: 'mixed_use',
    subCity: 'Kirkos',
    woreda: '13',
    houseNumber: '27B',
    landmark: 'Off Tito Street, behind the hotel row',
    yearBuilt: 2018,
    totalFloors: 5,
    units: [
      { label: 'G-01', floor: 0, typeLabel: 'Shop', areaSqm: 95, rentEtb: 55_000 },
      { label: 'G-02', floor: 0, typeLabel: 'Office', areaSqm: 80, rentEtb: 38_000 },
      { label: 'F-01', floor: 1, typeLabel: '2BR', areaSqm: 90, rentEtb: 24_000, bedrooms: 2, bathrooms: 1 },
      { label: 'F-02', floor: 1, typeLabel: '1BR', areaSqm: 60, rentEtb: 21_000, bedrooms: 1, bathrooms: 1 },
      { label: 'R-01', floor: 2, typeLabel: 'Office', areaSqm: 75, rentEtb: 36_000, status: 'vacant' },
    ],
  },
  {
    code: 'OA-03',
    name: 'Old Airport Garden Villas',
    type: 'single_family',
    subCity: 'Bole',
    woreda: '02',
    kebele: '08',
    houseNumber: 'New-D-23',
    landmark: 'Old Airport road, third compound after the church',
    yearBuilt: 2012,
    totalFloors: 2,
    notes: 'Two detached villas on one walled compound; shared gardener and gate guard.',
    buildings: [
      {
        name: 'Garden Wing',
        units: [{ label: 'MAIN', floor: 0, typeLabel: '4BR Villa', areaSqm: 240, rentEtb: 78_000, bedrooms: 4, bathrooms: 3 }],
      },
      {
        name: 'Annex',
        units: [{ label: 'ANX-1', floor: 0, typeLabel: '3BR Villa', areaSqm: 160, rentEtb: 65_000, bedrooms: 3, bathrooms: 2 }],
      },
    ],
  },
  {
    code: 'GR-04',
    name: 'Gerji Green Residences',
    type: 'residential_building',
    subCity: 'Yeka',
    woreda: '12',
    houseNumber: '148',
    landmark: 'Gerji, past the market toward the new ring road',
    yearBuilt: 2023,
    totalFloors: 3,
    notes: 'Studios and one-bedrooms aimed at young professionals; solar water heating on the roof.',
    units: [
      { label: '101', floor: 1, typeLabel: 'Studio', areaSqm: 38, rentEtb: 12_500, bathrooms: 1 },
      { label: '102', floor: 1, typeLabel: 'Studio', areaSqm: 40, rentEtb: 13_000, bathrooms: 1 },
      { label: '103', floor: 1, typeLabel: '1BR', areaSqm: 62, rentEtb: 16_800, bedrooms: 1, bathrooms: 1 },
      { label: '201', floor: 2, typeLabel: '1BR', areaSqm: 64, rentEtb: 17_200, bedrooms: 1, bathrooms: 1 },
      { label: '202', floor: 2, typeLabel: 'Studio', areaSqm: 41, rentEtb: 13_000, bathrooms: 1, status: 'vacant' },
      { label: '203', floor: 2, typeLabel: '1BR', areaSqm: 60, rentEtb: 16_000, bedrooms: 1, bathrooms: 1, status: 'vacant' },
    ],
  },
  {
    code: 'SB-05',
    name: 'Saris Business Plaza',
    type: 'commercial_building',
    subCity: 'Nifas Silk-Lafto',
    woreda: '04',
    houseNumber: '905',
    landmark: 'Saris Roundabout, adjacent to the bank branch',
    yearBuilt: 2016,
    totalFloors: 4,
    notes: 'Offices above, showroom floor at grade; passenger lift and 24/7 guard post.',
    units: [
      { label: 'F-01', floor: 1, typeLabel: 'Office', areaSqm: 140, rentEtb: 58_000 },
      { label: 'F-02', floor: 1, typeLabel: 'Office', areaSqm: 120, rentEtb: 52_000 },
      { label: 'F-03', floor: 2, typeLabel: 'Office', areaSqm: 110, rentEtb: 48_000 },
      { label: 'G-01', floor: 0, typeLabel: 'Retail', areaSqm: 130, rentEtb: 62_000 },
    ],
  },
];

type TenantSpec = {
  fullName: string;
  phone: string;
  language: string;
  email?: string;
  employer?: string;
  idType: string;
};

const TENANTS: TenantSpec[] = [
  { fullName: 'Dawit Hailegebriel', phone: '+251911234567', language: 'am', email: 'dawit.hailegebriel@example.com', employer: 'Ethiopian Airlines', idType: 'national_id_fayda' },
  { fullName: 'Abebe Tadesse', phone: '+251911305214', language: 'am', email: 'abebe.tadesse@example.com', employer: 'Ethio Telecom', idType: 'kebele_id' },
  { fullName: 'Selamawit Girmaye', phone: '+251912480957', language: 'am', email: 'selamawit.girmaye@example.com', employer: 'Commercial Bank of Ethiopia', idType: 'national_id_fayda' },
  { fullName: 'Hanna Guesh', phone: '+251913762481', language: 'en', email: 'hanna.guesh@example.com', employer: 'Awash Bank', idType: 'kebele_id' },
  { fullName: 'Tigist Ayenew', phone: '+251911706245', language: 'am', email: 'tigist.ayenew@example.com', employer: 'Addis Ababa University', idType: 'national_id_fayda' },
  { fullName: 'Kidist Gebre', phone: '+251912503876', language: 'am', email: 'kidist.gebre@example.com', employer: 'St. Paul\u2019s Hospital', idType: 'kebele_id' },
  { fullName: 'Meron Tesfaye', phone: '+251921445860', language: 'en', email: 'meron.tesfaye@example.com', employer: 'United Nations ECA', idType: 'passport' },
  { fullName: 'Bethelhem Negeru', phone: '+251913118024', language: 'am', email: 'bethelhem.negeru@example.com', employer: 'Ministry of Health', idType: 'national_id_fayda' },
  { fullName: 'Tewodros Ayele', phone: '+251911694172', language: 'am', email: 'tewodros.ayele@example.com', employer: 'Self-employed (consulting)', idType: 'kebele_id' },
  { fullName: 'Bereket Fikre', phone: '+251912640753', language: 'ti', email: 'bereket.fikre@example.com', employer: 'Owns a pharmacy (G-01)', idType: 'national_id_fayda' },
  { fullName: 'Nahom Solomon', phone: '+251913926604', language: 'en', email: 'nahom.solomon@example.com', employer: 'IT consultancy (G-02)', idType: 'national_id_fayda' },
  { fullName: 'Hiwot Alemayehu', phone: '+251911478230', language: 'am', email: 'hiwot.alemayehu@example.com', employer: 'Zemen Bank', idType: 'kebele_id' },
  { fullName: 'Yonas Bekalu', phone: '+251921850347', language: 'en', email: 'yonas.bekalu@example.com', employer: 'Ethiopian Shipping and Logistics', idType: 'national_id_fayda' },
  { fullName: 'Mahlet Hagos', phone: '+251912573084', language: 'am', email: 'mahlet.hagos@example.com', employer: 'Hilton Addis', idType: 'kebele_id' },
  { fullName: 'Samuel Mulugeta', phone: '+251913499612', language: 'am', email: 'samuel.mulugeta@example.com', employer: 'Dashen Bank', idType: 'national_id_fayda' },
  { fullName: 'Liya Tesfahun', phone: '+251911276489', language: 'am', employer: 'Tikur Anbessa Hospital', idType: 'national_id_fayda' },
  { fullName: 'Eyob Kassahun', phone: '+251912820471', language: 'om', employer: 'Addis Ababa Education Bureau', idType: 'kebele_id' },
  { fullName: 'Rahel Mekonnen', phone: '+251913682015', language: 'en', email: 'rahel.mekonnen@example.com', employer: 'Ethio Telecom', idType: 'national_id_fayda' },
  { fullName: 'Efrata Girma', phone: '+251911953748', language: 'am', employer: 'Ethiopian Airlines (cabin crew)', idType: 'kebele_id' },
  { fullName: 'Kalkidan Ayele', phone: '+251922410658', language: 'en', email: 'kalkidan.ayele@example.com', employer: 'Abyssinia Digital PLC', idType: 'business_license_tin' },
  { fullName: 'Mikias Tsegaye', phone: '+251912341076', language: 'am', employer: 'Sofomer Trading PLC', idType: 'business_license_tin' },
  { fullName: 'Sofia Kebede', phone: '+251913570214', language: 'en', email: 'sofia.kebede@example.com', employer: 'Sofia Kebede Law Office', idType: 'national_id_fayda' },
  { fullName: 'Fikadu Legesse', phone: '+251911684502', language: 'am', employer: 'Legesse Electronics (retail)', idType: 'business_license_tin' },
  { fullName: 'Mahlet Tadesse', phone: '+251912907615', language: 'am', employer: 'Commercial Bank of Ethiopia', idType: 'kebele_id' },
];

type LeaseSpec = {
  ref: string;
  unitKey: string; // `${propertyCode}:${unitLabel}`
  tenantName: string;
  dueDay: number;
  /** Negative shift of the Ethiopian period the lease starts in. */
  startShift: number;
  status: 'active' | 'pending' | 'expired';
  behavior: 'reliable' | 'late' | 'partial' | 'delinquent' | 'ended' | 'none';
  endShift?: number; // expired: first NOT-billed period
  frequency?: 'monthly' | 'quarterly';
  escalation?: { percent: number; everyMonths: number };
  depositMonths: number;
  graceDays?: number;
};

const LEASES: LeaseSpec[] = [
  { ref: 'RHQ-101', unitKey: 'MH-01:101', tenantName: 'Dawit Hailegebriel', dueDay: 5, startShift: -13, status: 'active', behavior: 'reliable', depositMonths: 2 },
  { ref: 'RHQ-102', unitKey: 'MH-01:102', tenantName: 'Abebe Tadesse', dueDay: 5, startShift: -13, status: 'active', behavior: 'late', depositMonths: 2, graceDays: 5 },
  { ref: 'RHQ-103', unitKey: 'MH-01:103', tenantName: 'Selamawit Girmaye', dueDay: 10, startShift: -10, status: 'active', behavior: 'reliable', depositMonths: 1 },
  { ref: 'RHQ-104', unitKey: 'MH-01:201', tenantName: 'Hanna Guesh', dueDay: 5, startShift: -13, status: 'active', behavior: 'delinquent', depositMonths: 2 },
  { ref: 'RHQ-105', unitKey: 'MH-01:202', tenantName: 'Tigist Ayenew', dueDay: 7, startShift: -9, status: 'active', behavior: 'partial', depositMonths: 1 },
  { ref: 'RHQ-106', unitKey: 'MH-01:203', tenantName: 'Kidist Gebre', dueDay: 5, startShift: -13, status: 'active', behavior: 'reliable', depositMonths: 1 },
  { ref: 'RHQ-107', unitKey: 'MH-01:301', tenantName: 'Meron Tesfaye', dueDay: 1, startShift: -8, status: 'active', behavior: 'reliable', escalation: { percent: 5, everyMonths: 12 }, depositMonths: 2 },
  { ref: 'RHQ-108', unitKey: 'MH-01:302', tenantName: 'Bethelhem Negeru', dueDay: 5, startShift: -11, status: 'active', behavior: 'partial', depositMonths: 2 },
  { ref: 'RHQ-109', unitKey: 'MH-01:303', tenantName: 'Tewodros Ayele', dueDay: 5, startShift: -13, status: 'expired', endShift: -2, behavior: 'ended', depositMonths: 1 },
  { ref: 'RHQ-110', unitKey: 'KC-02:G-01', tenantName: 'Bereket Fikre', dueDay: 1, startShift: -13, status: 'active', behavior: 'reliable', frequency: 'quarterly', depositMonths: 3 },
  { ref: 'RHQ-111', unitKey: 'KC-02:G-02', tenantName: 'Nahom Solomon', dueDay: 1, startShift: -5, status: 'active', behavior: 'partial', depositMonths: 2 },
  { ref: 'RHQ-112', unitKey: 'KC-02:F-02', tenantName: 'Hiwot Alemayehu', dueDay: 15, startShift: -6, status: 'active', behavior: 'reliable', depositMonths: 2 },
  { ref: 'RHQ-113', unitKey: 'OA-03:MAIN', tenantName: 'Yonas Bekalu', dueDay: 5, startShift: -12, status: 'active', behavior: 'reliable', depositMonths: 2 },
  { ref: 'RHQ-114', unitKey: 'OA-03:ANX-1', tenantName: 'Mahlet Hagos', dueDay: 5, startShift: -13, status: 'active', behavior: 'late', depositMonths: 2, graceDays: 5 },
  { ref: 'RHQ-115', unitKey: 'KC-02:F-01', tenantName: 'Samuel Mulugeta', dueDay: 5, startShift: -7, status: 'active', behavior: 'reliable', depositMonths: 2 },
  { ref: 'RHQ-116', unitKey: 'GR-04:101', tenantName: 'Liya Tesfahun', dueDay: 5, startShift: -13, status: 'active', behavior: 'reliable', depositMonths: 1 },
  { ref: 'RHQ-117', unitKey: 'GR-04:102', tenantName: 'Eyob Kassahun', dueDay: 5, startShift: -13, status: 'active', behavior: 'partial', depositMonths: 1 },
  { ref: 'RHQ-118', unitKey: 'GR-04:103', tenantName: 'Rahel Mekonnen', dueDay: 7, startShift: -12, status: 'active', behavior: 'reliable', depositMonths: 1 },
  { ref: 'RHQ-119', unitKey: 'GR-04:201', tenantName: 'Efrata Girma', dueDay: 5, startShift: -11, status: 'active', behavior: 'late', depositMonths: 1, graceDays: 5 },
  { ref: 'RHQ-120', unitKey: 'SB-05:F-01', tenantName: 'Kalkidan Ayele', dueDay: 1, startShift: -13, status: 'active', behavior: 'reliable', frequency: 'quarterly', depositMonths: 3 },
  { ref: 'RHQ-121', unitKey: 'SB-05:F-02', tenantName: 'Mikias Tsegaye', dueDay: 1, startShift: -4, status: 'active', behavior: 'reliable', depositMonths: 2 },
  { ref: 'RHQ-122', unitKey: 'SB-05:F-03', tenantName: 'Sofia Kebede', dueDay: 1, startShift: -13, status: 'active', behavior: 'partial', depositMonths: 2 },
  { ref: 'RHQ-123', unitKey: 'SB-05:G-01', tenantName: 'Fikadu Legesse', dueDay: 1, startShift: -13, status: 'active', behavior: 'reliable', depositMonths: 3 },
  { ref: 'RHQ-124', unitKey: 'GR-04:203', tenantName: 'Tewodros Ayele', dueDay: 5, startShift: 1, status: 'pending', behavior: 'none', depositMonths: 1 },
];

/** Spouse co-signing the Medhanialem 101 lease. */
const CO_TENANTS = [{ leaseRef: 'RHQ-101', tenantName: 'Mahlet Tadesse' }];

type VendorSpec = { name: string; category: string; phone: string; tin: string };

const VENDORS: VendorSpec[] = [
  { name: 'Foka Plumbing & Water Works', category: 'plumbing', phone: '+251911234900', tin: '0064512293' },
  { name: 'Addis Rotor Electromechanical', category: 'electrical', phone: '+251911234901', tin: '0064512294' },
  { name: 'Zemen Elevator Services', category: 'hvac', phone: '+251911234902', tin: '0064512295' },
  { name: 'Tana Facility Care', category: 'cleaning', phone: '+251911234903', tin: '0064512296' },
];

type WorkOrderSpec = {
  title: string;
  description: string;
  category: string;
  priority: string;
  status: string;
  unitKey?: string;
  tenantName?: string;
  vendorName?: string;
  maintainerName?: string;
  reportedDaysAgo: number;
  scheduledInDays?: number;
  completedDaysAgo?: number;
  estimatedEtb?: number;
  actualEtb?: number;
  notes?: { authorName: string; body: string; internal: boolean; daysAgo: number }[];
};

const WORK_ORDERS: WorkOrderSpec[] = [
  {
    title: 'Water pump losing pressure overnight',
    description: 'The rooftop pump loses prime every night; mornings start with no water on floors 3 and 4 until it is restarted by hand.',
    category: 'water_pump',
    priority: 'urgent',
    status: 'open',
    reportedDaysAgo: 2,
    estimatedEtb: 3_500,
  },
  {
    title: 'Shop roller shutter stuck halfway',
    description: 'The ground-floor shop shutter stops at half height; the tenant is currently opening the side door for customers.',
    category: 'carpentry',
    priority: 'high',
    status: 'assigned',
    unitKey: 'KC-02:G-01',
    tenantName: 'Bereket Fikre',
    maintainerName: 'Girma Metalworks',
    reportedDaysAgo: 4,
    scheduledInDays: 2,
    estimatedEtb: 4_200,
  },
  {
    title: 'Elevator jerks between floors 2 and 3',
    description: 'Passengers feel two hard jolts between floors 2 and 3; the display flickers at the same time.',
    category: 'hvac',
    priority: 'normal',
    status: 'in_progress',
    unitKey: 'SB-05:F-03',
    tenantName: 'Sofia Kebede',
    vendorName: 'Zemen Elevator Services',
    reportedDaysAgo: 9,
    estimatedEtb: 15_000,
    notes: [
      { authorName: 'Zemen Elevator Services', body: 'Guide shoes are worn past tolerance on the counterweight side; parts ordered from the importer.', internal: false, daysAgo: 7 },
      { authorName: 'Rentalo Operations', body: 'Quote approved up to 15,000 ETB. Ask the importer for the expected arrival date in writing.', internal: true, daysAgo: 6 },
    ],
  },
  {
    title: 'Circuit breaker trips when heater runs',
    description: 'The bedroom breaker trips within minutes of the electric heater turning on; the tenant is using the hallway socket meanwhile.',
    category: 'electrical',
    priority: 'high',
    status: 'in_progress',
    unitKey: 'GR-04:102',
    tenantName: 'Eyob Kassahun',
    vendorName: 'Addis Rotor Electromechanical',
    reportedDaysAgo: 5,
    estimatedEtb: 2_800,
  },
  {
    title: 'Generator 250-hour service',
    description: 'Scheduled preventive service for the standby generator: oil, filters, battery check and load test.',
    category: 'generator',
    priority: 'normal',
    status: 'completed',
    vendorName: 'Addis Rotor Electromechanical',
    reportedDaysAgo: 25,
    completedDaysAgo: 20,
    estimatedEtb: 9_000,
    actualEtb: 8_600,
  },
  {
    title: 'Garden irrigation timer stuck',
    description: 'The irrigation timer freezes on the evening cycle and floods the lower lawn; valve 3 sticks open.',
    category: 'plumbing',
    priority: 'low',
    status: 'completed',
    unitKey: 'OA-03:MAIN',
    tenantName: 'Yonas Bekalu',
    vendorName: 'Foka Plumbing & Water Works',
    reportedDaysAgo: 32,
    completedDaysAgo: 29,
    actualEtb: 1_500,
  },
  {
    title: 'Repaint lobby after water stain',
    description: 'A stain from the March rains spread across the lobby ceiling; repaint after the painter quotes the compound wall too.',
    category: 'painting',
    priority: 'low',
    status: 'on_hold',
    reportedDaysAgo: 14,
    estimatedEtb: 6_500,
  },
  {
    title: 'Office air conditioner not cooling',
    description: 'The split unit runs but the air stays warm in the afternoons; filter cleaned by the tenant with no change.',
    category: 'hvac',
    priority: 'normal',
    status: 'open',
    unitKey: 'SB-05:F-02',
    tenantName: 'Mikias Tsegaye',
    reportedDaysAgo: 1,
    estimatedEtb: 4_500,
  },
];

type NoticeSpec = {
  title: string;
  body: string;
  audience: string;
  publishedDaysAgo: number;
};

const NOTICES: NoticeSpec[] = [
  {
    title: 'Water tank cleaning this Saturday',
    body: 'The compound water tanks at Medhanialem Heights will be cleaned this Saturday from 8:00 to 12:00. Water to upper floors will be off during the work. Please store enough water for the morning. The guard will let the crew in.',
    audience: 'tenants',
    publishedDaysAgo: 3,
  },
  {
    title: 'Gena holiday office hours',
    body: 'The rental office closes for the Gena holiday and reopens two days later. The emergency maintenance line stays open throughout; for anything urgent call the number on your lease agreement. Rent receipts continue to be issued when the office reopens.',
    audience: 'tenants',
    publishedDaysAgo: 1,
  },
  {
    title: 'Annual fire-equipment inspection next month',
    body: 'Tana Facility Care will test extinguishers, hose reels and alarm panels across all five properties next month. Unit visits take about ten minutes each; schedule will be shared a week ahead. Owners of occupied units: expect a knock, no need to prepare anything.',
    audience: 'staff',
    publishedDaysAgo: 6,
  },
];

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

const unitKeyOf = (propertyCode: string, unitLabel: string) => `${propertyCode}:${unitLabel}`;

async function ensureReferenceData(): Promise<void> {
  for (const region of ETHIOPIAN_REGIONS) {
    await prisma.region.upsert({
      where: { code: region.code },
      create: { code: region.code, name: region.name, nameAm: region.nameAm, type: region.type },
      update: { name: region.name, nameAm: region.nameAm, type: region.type },
    });
  }
  const addis = await prisma.region.findUniqueOrThrow({ where: { code: 'AA' } });
  for (const city of ['Addis Ababa', 'Bishoftu', 'Adama']) {
    await prisma.city.upsert({
      where: { regionId_name: { regionId: addis.id, name: city } },
      create: { regionId: addis.id, name: city },
      update: {},
    });
  }
  const idTypes = [
    { code: 'kebele_id', label: 'Kebele ID', labelAm: 'የቀበሌ መታወቂያ' },
    { code: 'national_id_fayda', label: 'National ID (Fayda)', labelAm: 'ብሔራዊ መታወቂያ (ፋይዳ)' },
    { code: 'passport', label: 'Passport', labelAm: 'ፓስፖርት' },
    { code: 'drivers_license', label: 'Driving licence', labelAm: 'የመንጃ ፍቃድ' },
    { code: 'business_license_tin', label: 'Business license / TIN', labelAm: 'የንግድ ፈቃድ / ቲን' },
  ];
  for (const type of idTypes) {
    const existingType = await prisma.tenantIdType.findFirst({
      where: { organizationId: null, code: type.code },
    });
    if (existingType) continue;
    await prisma.tenantIdType.create({ data: { code: type.code, label: type.label, labelAm: type.labelAm } });
  }
}

async function schemaGuard(): Promise<void> {
  const requiredTables = ['Region', 'City', 'TenantIdType', 'Organization', 'Membership'];
  const found = await prisma.$queryRaw<{ table_name: string }[]>`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name IN (${Prisma.join(requiredTables)})
  `;
  const foundTables = new Set(found.map((row) => row.table_name));
  const missing = requiredTables.filter((table) => !foundTables.has(table));
  if (missing.length > 0) {
    throw new Error(
      'The database schema is incomplete — run `prisma migrate deploy` before seeding ' +
        `(missing tables: ${missing.join(', ')})`,
    );
  }
}

/** Enrol a tenant for the OTP portal without requiring a staff actor. */
async function enrollPortalWithoutActor(organizationId: string, tenantId: string): Promise<void> {
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
  const user = await prisma.user.create({
    data: {
      email: `portal-${tenant.id}@tenants.invalid`,
      fullName: tenant.fullName,
      phone: tenant.phone ?? null,
      language: tenant.language ?? 'en',
      // Unusable password: portal login is OTP-only by design.
      passwordHash: await hashPassword(randomUUID() + randomUUID()),
    },
  });
  await prisma.membership.create({
    data: { organizationId, userId: user.id, role: 'tenant', status: 'active', acceptedAt: new Date() },
  });
  await prisma.tenant.update({
    where: { id: tenant.id },
    data: { userId: user.id, portalEnabledAt: new Date() },
  });
  await recordAudit(prisma, {
    organizationId,
    actorUserId: null,
    action: 'create',
    entityType: 'TenantPortal',
    entityId: tenant.id,
    after: { source: 'seed-content' },
  });
}

// ---------------------------------------------------------------------------
// Phase A — the portfolio, in one transaction
// ---------------------------------------------------------------------------

async function createPortfolio(orgId: string, actorUserId: string | null): Promise<void> {
  await prisma.$transaction(
    async (tx) => {
      const landlord = await tx.owner.findFirst({ where: { organizationId: orgId, defaultKey: 'self' } });
      const ownerId =
        landlord?.id ??
        (
          await tx.owner.create({
            data: { organizationId: orgId, name: 'Rentalo HQ', defaultKey: 'self' },
          })
        ).id;

      const unitIds = new Map<string, string>();
      const propertyIds = new Map<string, string>();
      for (const spec of PROPERTIES) {
        const property = await tx.property.create({
          data: {
            organizationId: orgId,
            ownerId,
            name: spec.name,
            code: spec.code,
            type: spec.type,
            regionCode: 'AA',
            region: 'Addis Ababa',
            cityOrZone: 'Addis Ababa',
            subCity: spec.subCity,
            woreda: spec.woreda,
            kebele: spec.kebele,
            houseNumber: spec.houseNumber,
            street: spec.street,
            landmark: spec.landmark,
            yearBuilt: spec.yearBuilt,
            totalFloors: spec.totalFloors,
            notes: spec.notes,
          },
        });
        propertyIds.set(spec.code, property.id);

        const flatUnits = spec.units ?? [];
        for (const unit of flatUnits) {
          const created = await tx.unit.create({
            data: {
              organizationId: orgId,
              propertyId: property.id,
              label: unit.label,
              floor: unit.floor,
              bedrooms: unit.bedrooms ?? null,
              bathrooms: unit.bathrooms ?? null,
              areaSqm: unit.areaSqm,
              marketRentMinor: minor(unit.rentEtb),
              typeLabel: unit.typeLabel,
              status: unit.status ?? 'occupied',
              currency: 'ETB',
            },
          });
          unitIds.set(unitKeyOf(spec.code, unit.label), created.id);
        }

        for (const building of spec.buildings ?? []) {
          const createdBuilding = await tx.building.create({
            data: { organizationId: orgId, propertyId: property.id, name: building.name },
          });
          for (const unit of building.units) {
            const created = await tx.unit.create({
              data: {
                organizationId: orgId,
                propertyId: property.id,
                buildingId: createdBuilding.id,
                label: unit.label,
                floor: unit.floor,
                bedrooms: unit.bedrooms ?? null,
                bathrooms: unit.bathrooms ?? null,
                areaSqm: unit.areaSqm,
                marketRentMinor: minor(unit.rentEtb),
                typeLabel: unit.typeLabel,
                status: unit.status ?? 'occupied',
                currency: 'ETB',
              },
            });
            unitIds.set(unitKeyOf(spec.code, unit.label), created.id);
          }
        }
      }

      const tenantIds = new Map<string, string>();
      for (const [index, spec] of TENANTS.entries()) {
        const idNumber = `${REF_PREFIX}-ID-${String(index + 1).padStart(4, '0')}`;
        const tenant = await tx.tenant.create({
          data: {
            organizationId: orgId,
            fullName: spec.fullName,
            phone: spec.phone,
            email: spec.email,
            language: spec.language,
            nationality: 'Ethiopian',
            employer: spec.employer,
            emergencyContactName: index % 2 === 0 ? 'Family contact' : 'Work contact',
            emergencyContactPhone: `+251911100${String(index + 10).padStart(2, '0')}`,
            idDocuments: {
              create: {
                organizationId: orgId,
                typeCode: spec.idType,
                numberEncrypted: encryptField(idNumber),
                numberLast4: lastFour(idNumber),
                issuedBy: 'Addis Ababa',
                issuedAt: addDays(new Date(), -600),
              },
            },
          },
        });
        tenantIds.set(spec.fullName, tenant.id);
      }

      const leaseIds = new Map<string, string>();
      const ethiopianToday = utcDateToCivil(new Date(), 'ethiopian');
      const currentPeriod = periodForDate(ethiopianToday);
      const periodStartUtc = (shift: number) =>
        civilToUtcDate(periodStart(parsePeriodKey(shiftPeriod(currentPeriod, shift).key, 'ethiopian')));

      for (const spec of LEASES) {
        const unitId = unitIds.get(spec.unitKey);
        const tenantId = tenantIds.get(spec.tenantName);
        if (!unitId || !tenantId) {
          throw new Error(`lease ${spec.ref}: unknown unit "${spec.unitKey}" or tenant "${spec.tenantName}"`);
        }
        const unit = await tx.unit.findUniqueOrThrow({ where: { id: unitId } });
        const rentMinor = unit.marketRentMinor ?? 0n;
        const depositMinor = rentMinor * BigInt(spec.depositMonths);
        const endDate =
          spec.status === 'expired' && spec.endShift !== undefined
            ? addDays(periodStartUtc(spec.endShift), -1)
            : null;
        const lease = await tx.lease.create({
          data: {
            organizationId: orgId,
            unitId,
            tenantId,
            referenceNumber: spec.ref,
            billingCalendar: 'ethiopian',
            status: spec.status,
            startDate: periodStartUtc(spec.startShift),
            endDate,
            rentAmountMinor: rentMinor,
            currency: 'ETB',
            billingFrequency: spec.frequency ?? 'monthly',
            dueDayOfMonth: spec.dueDay,
            gracePeriodDays: spec.graceDays ?? 0,
            depositType: 'months_of_rent',
            depositMonths: spec.depositMonths,
            depositAmountMinor: depositMinor,
            depositHeldMinor: spec.status === 'active' ? depositMinor : 0n,
            escalationPercent: spec.escalation?.percent,
            escalationEveryMonths: spec.escalation?.everyMonths,
            signedAt: spec.status === 'pending' ? null : addDays(periodStartUtc(spec.startShift), -3),
          },
        });
        leaseIds.set(spec.ref, lease.id);
      }

      for (const coTenant of CO_TENANTS) {
        const leaseId = leaseIds.get(coTenant.leaseRef);
        const tenantId = tenantIds.get(coTenant.tenantName);
        if (!leaseId || !tenantId) {
          throw new Error(`co-tenant: unknown lease "${coTenant.leaseRef}" or tenant "${coTenant.tenantName}"`);
        }
        await tx.leaseCoTenant.create({
          data: { leaseId, tenantId, role: 'co_tenant' },
        });
      }

      const vendorIds = new Map<string, string>();
      for (const spec of VENDORS) {
        const vendor = await tx.vendor.create({
          data: {
            organizationId: orgId,
            name: spec.name,
            category: spec.category,
            phone: spec.phone,
            email: `${spec.name.split(' ')[0]!.toLowerCase()}@example.com`,
            tinNumber: spec.tin,
            notes: 'Preferred vendor — frame agreement rates.',
          },
        });
        vendorIds.set(spec.name, vendor.id);
      }

      const now = new Date();
      for (const spec of WORK_ORDERS) {
        const unitId = spec.unitKey ? unitIds.get(spec.unitKey) : null;
        const propertyCode = spec.unitKey ? spec.unitKey.split(':')[0]! : 'MH-01';
        const tenantId = spec.tenantName ? tenantIds.get(spec.tenantName) ?? null : null;
        await tx.workOrder.create({
          data: {
            organizationId: orgId,
            propertyId: propertyIds.get(propertyCode)!,
            unitId,
            tenantId,
            vendorId: spec.vendorName ? vendorIds.get(spec.vendorName) ?? null : null,
            maintainerName: spec.maintainerName ?? null,
            title: spec.title,
            description: spec.description,
            category: spec.category,
            priority: spec.priority,
            status: spec.status,
            reportedAt: addDays(now, -spec.reportedDaysAgo),
            scheduledFor: spec.scheduledInDays !== undefined ? addDays(now, spec.scheduledInDays) : null,
            completedAt: spec.completedDaysAgo !== undefined ? addDays(now, -spec.completedDaysAgo) : null,
            estimatedCostMinor: spec.estimatedEtb !== undefined ? minor(spec.estimatedEtb) : null,
            actualCostMinor: spec.actualEtb !== undefined ? minor(spec.actualEtb) : null,
            currency: 'ETB',
            createdById: actorUserId,
            notes: spec.notes
              ? {
                  create: spec.notes.map((note) => ({
                    organizationId: orgId,
                    authorName: note.authorName,
                    body: note.body,
                    internal: note.internal,
                    createdAt: addDays(now, -note.daysAgo),
                  })),
                }
              : undefined,
          },
        });
      }

      for (const spec of NOTICES) {
        await tx.notice.create({
          data: {
            organizationId: orgId,
            title: spec.title,
            body: spec.body,
            audience: spec.audience,
            authorUserId: actorUserId,
            publishedAt: addDays(now, -spec.publishedDaysAgo),
          },
        });
      }

      // Unverified tax defaults, so the org's tax screen is data, not empty.
      for (const [code, entry] of Object.entries(UNVERIFIED_TAX_DEFAULTS)) {
        await tx.taxRule.create({
          data: {
            organizationId: orgId,
            code,
            name: code.replace(/_/g, ' '),
            ratePercent: entry.ratePercent,
            brackets: entry.brackets ? (entry.brackets as never) : undefined,
            effectiveFrom: new Date('2026-01-01'),
            verified: false,
            notes: entry.note,
          },
        });
      }
    },
    { timeout: 120_000, maxWait: 10_000 },
  );
}

// ---------------------------------------------------------------------------
// Phase B — ledger, payments, enrolments, notifications (all re-derivable)
// ---------------------------------------------------------------------------

const PAYMENT_METHODS_CYCLE = [
  { method: 'telebirr' as const, provider: 'telebirr' as const },
  { method: 'bank_transfer' as const, provider: null },
  { method: 'cash' as const, provider: null },
  { method: 'cheque' as const, provider: null },
];

async function seedLedgerHistory(orgId: string, actorUserId: string | null): Promise<void> {
  const seedLeases = await prisma.lease.findMany({
    where: { organizationId: orgId, referenceNumber: { startsWith: `${REF_PREFIX}-` }, deletedAt: null },
    include: { unit: true, tenant: true },
    orderBy: { referenceNumber: 'asc' },
  });
  if (seedLeases.length === 0) {
    console.log('  no seed leases found — ledger history skipped (portfolio not created, or real content in use)');
    return;
  }

  const ethiopianToday = utcDateToCivil(new Date(), 'ethiopian');
  const currentPeriod = periodForDate(ethiopianToday);
  // Lease starts (Phase A above) are real civil dates on the raw 13-month
  // axis; this charges backfill walks the billed axis instead.
  const billedPeriodKeyOf = (shift: number) => shiftBilledPeriod(currentPeriod, shift).key;
  /** Twelve billed periods of history, current included (Pagume never bills). */
  const BACKFILL_PERIODS = 12;
  const periodKeys = Array.from({ length: BACKFILL_PERIODS }, (_, index) =>
    billedPeriodKeyOf(index - (BACKFILL_PERIODS - 1)),
  );
  // All of the keys above are billed periods — Pagume (EC month 13) never
  // bills, so the extras below can safely anchor on the rent charges that
  // exist per lease.
  const billingLeaseIds = seedLeases
    .filter((lease) => lease.referenceNumber !== 'RHQ-124')
    .map((lease) => lease.id);

  console.log('  generating rent charges (idempotent) ...');
  const generation = await generateCharges(prisma, {
    organizationId: orgId,
    periodKeys,
    leaseIds: billingLeaseIds,
    actorUserId,
  });
  console.log(
    `  rent charges: ${generation.created} created, ${generation.skippedExisting} already present`,
  );

  const leaseByRef = new Map(seedLeases.map((lease) => [lease.referenceNumber!, lease]));
  const specByRef = new Map(LEASES.map((spec) => [spec.ref, spec]));

  // Rent charges per lease, oldest first — extras anchor on these real rows so
  // quarterly leases work (a fixed period offset could land on an unbilled
  // quarter) and a re-run can never accumulate one-off charges.
  const rentChargesOf = async (leaseId: string) =>
    (
      await prisma.charge.findMany({
        where: { leaseId, type: 'rent' },
        orderBy: { dueDate: 'asc' },
      })
    ).slice();
  const fromEnd = <T>(rows: T[], n: number): T => rows[rows.length - n]!;

  // --- extra charges the generator does not create ---------------------------
  // Water and compound service on the Medhanialem 101 lease, on its last six
  // billed periods, each with its ledger entry so the ledger reconciles.
  const waterLease = leaseByRef.get('RHQ-101')!;
  const waterRentCharges = await rentChargesOf(waterLease.id);
  const extras: { type: string; description: string; amountMinor: bigint }[] = [
    { type: 'utility_water', description: 'Water utility — building meter share', amountMinor: 45_000n },
    { type: 'service_charge', description: 'Compound service charge — guard, generator, cleaning', amountMinor: 150_000n },
  ];
  let extrasCreated = 0;
  for (const rentCharge of waterRentCharges.slice(-6)) {
    const periodKey = rentCharge.periodKey!;
    for (const extra of extras) {
      const existing = await prisma.charge.findFirst({
        where: { leaseId: waterLease.id, periodKey, type: extra.type },
      });
      if (existing) continue;
      const charge = await prisma.charge.create({
        data: {
          organizationId: orgId,
          leaseId: waterLease.id,
          tenantId: waterLease.tenantId,
          unitId: waterLease.unitId,
          type: extra.type,
          description: extra.description,
          periodKey,
          periodCalendar: 'ethiopian',
          periodStart: rentCharge.periodStart,
          periodEnd: rentCharge.periodEnd,
          dueDate: rentCharge.dueDate,
          amountMinor: extra.amountMinor,
          currency: 'ETB',
          status: 'open',
          createdById: actorUserId,
        },
      });
      await postLedgerEntry(prisma, {
        organizationId: orgId,
        leaseId: waterLease.id,
        chargeId: charge.id,
        kind: 'charge',
        amountMinor: extra.amountMinor,
        currency: 'ETB',
        occurredAt: rentCharge.periodStart,
        memo: `${extra.type} ${periodKey} (${REF_PREFIX})`,
        createdById: actorUserId,
      });
      extrasCreated += 1;
    }
  }

  // Hanna (delinquent): a one-off late fee a few billed periods back, still
  // open. One-off per lease: a re-run can never accumulate more of them.
  const hannaLease = leaseByRef.get('RHQ-104')!;
  const hannaRentCharges = await rentChargesOf(hannaLease.id);
  const hannaLateFeeRent = fromEnd(hannaRentCharges, 4);
  const lateFeePeriodKey = hannaLateFeeRent.periodKey!;
  const lateFeeAmount = (hannaLease.rentAmountMinor * 2n) / 100n;
  const existingLateFee = await prisma.charge.findFirst({
    where: { leaseId: hannaLease.id, type: 'late_fee' },
  });
  if (!existingLateFee) {
    const lateFee = await prisma.charge.create({
      data: {
        organizationId: orgId,
        leaseId: hannaLease.id,
        tenantId: hannaLease.tenantId,
        unitId: hannaLease.unitId,
        type: 'late_fee',
        description: 'Late payment fee — 2% of monthly rent',
        periodKey: lateFeePeriodKey,
        periodCalendar: 'ethiopian',
        periodStart: hannaLateFeeRent.periodStart,
        periodEnd: hannaLateFeeRent.periodEnd,
        dueDate: addDays(hannaLateFeeRent.dueDate, 10),
        amountMinor: lateFeeAmount,
        currency: 'ETB',
        status: 'open',
        lateFeeAppliedAt: new Date(),
        createdById: actorUserId,
      },
    });
    await postLedgerEntry(prisma, {
      organizationId: orgId,
      leaseId: hannaLease.id,
      chargeId: lateFee.id,
      kind: 'charge',
      amountMinor: lateFeeAmount,
      currency: 'ETB',
      occurredAt: lateFee.dueDate,
      memo: `late_fee ${lateFeePeriodKey} (${REF_PREFIX})`,
      createdById: actorUserId,
    });
    extrasCreated += 1;
  }

  // Kalkidan (Saris F-01, quarterly): a parking charge the manager waived.
  // Quarterly lease — anchor on one of its actual billed quarters.
  const kalkidanLease = leaseByRef.get('RHQ-120')!;
  const kalkidanRentCharges = await rentChargesOf(kalkidanLease.id);
  const kalkidanRent = fromEnd(kalkidanRentCharges, 2);
  const parkingPeriodKey = kalkidanRent.periodKey!;
  const existingParking = await prisma.charge.findFirst({
    where: { leaseId: kalkidanLease.id, type: 'parking' },
  });
  if (!existingParking) {
    await prisma.charge.create({
      data: {
        organizationId: orgId,
        leaseId: kalkidanLease.id,
        tenantId: kalkidanLease.tenantId,
        unitId: kalkidanLease.unitId,
        type: 'parking',
        description: 'Reserved parking — basement bay 2',
        periodKey: parkingPeriodKey,
        periodCalendar: 'ethiopian',
        periodStart: kalkidanRent.periodStart,
        periodEnd: kalkidanRent.periodEnd,
        dueDate: kalkidanRent.dueDate,
        amountMinor: 100_000n,
        currency: 'ETB',
        status: 'waived',
        waiverReason: 'Goodwill — elevator refurbishment caused repeated closures',
        createdById: actorUserId,
      },
    });
    extrasCreated += 1;
  }
  console.log(`  extra charges: ${extrasCreated} created (water, service, late fee, waived parking)`);

  // --- payments: per-lease behaviour across the backfill ---------------------
  let paymentsCreated = 0;
  let paymentsSkipped = 0;

  // Extra charges are paid too when the tenant is a reliable payer; give each
  // charge type its own reference suffix so every payment reference is unique
  // and a resumed run cannot mistake one for the other.
  const extraSuffixOf = (type: string): string => {
    if (type === 'utility_water') return 'w';
    if (type === 'service_charge') return 's';
    if (type === 'late_fee') return 'f';
    if (type === 'parking') return 'p';
    return 'x';
  };

  const pay = async (
    lease: (typeof seedLeases)[number],
    chargeId: string,
    amountMinor: bigint,
    paidAt: Date,
    method: (typeof PAYMENT_METHODS_CYCLE)[number],
    suffix: string,
  ): Promise<void> => {
    const reference = `${REF_PREFIX}-P-${lease.referenceNumber!.slice(4)}-${suffix}`;
    const existing = await prisma.payment.findFirst({ where: { organizationId: orgId, reference } });
    if (existing) {
      paymentsSkipped += 1;
      return;
    }
    await recordPayment(prisma, {
      organizationId: orgId,
      actorUserId,
      leaseId: lease.id,
      amount: { amountMinor: Number(amountMinor), currency: 'ETB' },
      method: method.method,
      paidAt,
      provider: method.provider ?? null,
      providerRef: method.provider ? `${REF_PREFIX}-TT-${lease.referenceNumber!.slice(4)}-${suffix}` : null,
      reference,
      notes: 'Opening ledger backfill',
      allocations: [{ chargeId, amount: { amountMinor: Number(amountMinor), currency: 'ETB' } }],
    });
    paymentsCreated += 1;
  };

  for (const lease of seedLeases) {
    const spec = specByRef.get(lease.referenceNumber!);
    if (!spec || spec.behavior === 'none') continue;
    const charges = await prisma.charge.findMany({
      where: { leaseId: lease.id, type: 'rent' },
      orderBy: { dueDate: 'asc' },
    });

    for (const [index, charge] of charges.entries()) {
      const method = PAYMENT_METHODS_CYCLE[index % PAYMENT_METHODS_CYCLE.length]!;
      const suffix = charge.periodKey ?? String(index);
      if (spec.behavior === 'reliable') {
        // Every bill, two days early, full amount — including the extras.
        const extraCharges = await prisma.charge.findMany({
          where: { leaseId: lease.id, dueDate: charge.dueDate, status: 'open', type: { not: 'rent' } },
        });
        await pay(lease, charge.id, charge.amountMinor, addDays(charge.dueDate, -2), method, suffix);
        for (const extra of extraCharges) {
          await pay(
            lease,
            extra.id,
            extra.amountMinor,
            addDays(charge.dueDate, -2),
            method,
            `${suffix}-${extraSuffixOf(extra.type)}`,
          );
        }
      } else if (spec.behavior === 'late') {
        // Always pays in full — six days after the due date, every time.
        await pay(lease, charge.id, charge.amountMinor, addDays(charge.dueDate, 6), { method: 'bank_transfer', provider: null }, suffix);
      } else if (spec.behavior === 'partial') {
        // 70% on the due date in cash; roughly every third bill gets caught up
        // two weeks later, the rest drifts as arrears.
        const part = (charge.amountMinor * 7n) / 10n;
        await pay(lease, charge.id, part, charge.dueDate, { method: 'cash', provider: null }, suffix);
        if (index % 3 === 1) {
          await pay(
            lease,
            charge.id,
            charge.amountMinor - part,
            addDays(charge.dueDate, 14),
            { method: 'bank_transfer', provider: null },
            `${suffix}-c`,
          );
        }
      } else if (spec.behavior === 'delinquent') {
        // Paid like clockwork — until three periods ago, then nothing at all.
        const stopPayingFrom = charges.length - 3;
        if (index < stopPayingFrom) {
          await pay(lease, charge.id, charge.amountMinor, addDays(charge.dueDate, -1), method, suffix);
        }
      } else if (spec.behavior === 'ended') {
        // The ended lease settled every bill before moving out.
        await pay(lease, charge.id, charge.amountMinor, addDays(charge.dueDate, -2), method, suffix);
      }
    }
  }
  console.log(`  payments: ${paymentsCreated} recorded, ${paymentsSkipped} already present`);
}

async function enrollAndNotify(orgId: string, actorUserId: string | null): Promise<void> {
  const seedLeases = await prisma.lease.findMany({
    where: { organizationId: orgId, referenceNumber: { startsWith: `${REF_PREFIX}-` }, deletedAt: null },
    include: { tenant: true },
  });
  if (seedLeases.length === 0) return;

  // --- portal enrolment (converging: only tenants still missing an account) ---
  const tenants = await prisma.tenant.findMany({
    where: { organizationId: orgId, deletedAt: null },
    orderBy: { fullName: 'asc' },
  });
  let enrolled = 0;
  for (const tenant of tenants) {
    if (tenant.userId) continue;
    if (actorUserId) {
      await enrollTenantPortal(prisma, { organizationId: orgId, actorUserId, tenantId: tenant.id });
    } else {
      await enrollPortalWithoutActor(orgId, tenant.id);
    }
    enrolled += 1;
  }
  console.log(
    enrolled > 0
      ? `  portal: ${enrolled} tenants enrolled for the OTP portal`
      : '  portal: all tenants already enrolled',
  );

  // --- in-app notifications (deduped per tenant and template) -----------------
  const specByRef = new Map(LEASES.map((spec) => [spec.ref, spec]));
  let notificationsCreated = 0;
  for (const lease of seedLeases) {
    const spec = specByRef.get(lease.referenceNumber!);
    if (!spec || spec.behavior === 'none') continue;
    const tenant = await prisma.tenant.findUniqueOrThrow({
      where: { id: lease.tenantId },
      select: { id: true, userId: true, language: true },
    });
    if (!tenant.userId) continue;
    const language = tenant.language ?? 'en';

    const existingKeys = new Set(
      (
        await prisma.notification.findMany({
          where: { recipientUserId: tenant.userId },
          select: { templateKey: true },
        })
      ).map((row) => row.templateKey),
    );

    const latestPayment = await prisma.payment.findFirst({
      where: { leaseId: lease.id, tenantId: tenant.id },
      orderBy: { paidAt: 'desc' },
    });
    if (latestPayment && !existingKeys.has('notification.payment_received')) {
      await prisma.notification.create({
        data: {
          organizationId: orgId,
          templateKey: 'notification.payment_received',
          channel: 'in_app',
          recipientUserId: tenant.userId,
          language,
          payload: { amount: etb(latestPayment.amountMinor) },
          status: 'sent',
          sentAt: latestPayment.paidAt,
          createdAt: latestPayment.paidAt,
        },
      });
      existingKeys.add('notification.payment_received');
      notificationsCreated += 1;
    }

    if (spec.behavior === 'delinquent' || spec.behavior === 'partial') {
      const oldestUnpaid = await prisma.charge.findFirst({
        where: { leaseId: lease.id, status: { in: ['open', 'partial'] }, type: 'rent' },
        orderBy: { dueDate: 'asc' },
      });
      if (oldestUnpaid && !existingKeys.has('notification.rent_overdue')) {
        await prisma.notification.create({
          data: {
            organizationId: orgId,
            templateKey: 'notification.rent_overdue',
            channel: 'in_app',
            recipientUserId: tenant.userId,
            language,
            payload: {
              amount: etb(oldestUnpaid.amountMinor - oldestUnpaid.paidMinor),
              dueDate: oldestUnpaid.dueDate.toISOString().slice(0, 10),
            },
            status: 'sent',
            sentAt: addDays(oldestUnpaid.dueDate, -2),
            createdAt: addDays(oldestUnpaid.dueDate, -2),
          },
        });
        existingKeys.add('notification.rent_overdue');
        notificationsCreated += 1;
      }
    } else {
      const nextDue = await prisma.charge.findFirst({
        where: { leaseId: lease.id, status: 'open', type: 'rent' },
        orderBy: { dueDate: 'asc' },
      });
      if (nextDue && !existingKeys.has('notification.rent_due_soon')) {
        await prisma.notification.create({
          data: {
            organizationId: orgId,
            templateKey: 'notification.rent_due_soon',
            channel: 'in_app',
            recipientUserId: tenant.userId,
            language,
            payload: {
              amount: etb(nextDue.amountMinor),
              dueDate: nextDue.dueDate.toISOString().slice(0, 10),
            },
            status: 'sent',
            sentAt: addDays(nextDue.dueDate, -3),
            createdAt: addDays(nextDue.dueDate, -3),
          },
        });
        existingKeys.add('notification.rent_due_soon');
        notificationsCreated += 1;
      }
    }
  }
  console.log(`  notifications: ${notificationsCreated} created`);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  if ((process.env.SEED_SKIP_CONTENT ?? '').trim() === '1') {
    console.log('SEED_SKIP_CONTENT=1 — content seed skipped.');
    return;
  }

  console.log(`\nContent seed (operator organization starter portfolio)`);
  await schemaGuard();
  await ensureReferenceData();

  const ownerOrgName = (process.env.SEED_OWNER_ORG_NAME ?? '').trim() || 'Rentalo HQ';
  const ownerOrgSlug = (process.env.SEED_OWNER_ORG_SLUG ?? '').trim() || slugFor(ownerOrgName);

  // --- platform admins that already exist (accounts are minted by seed-prod) --
  console.log('\nPlatform administrators');
  const adminEmails = parseAdminEmails();
  const adminUsers = [];
  for (const email of adminEmails) {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (!existing) {
      console.log(`  missing : ${email} — created by prisma/seed-prod.ts (README §3a), skipped here`);
      continue;
    }
    if (!existing.isPlatformAdmin) {
      await prisma.user.update({ where: { id: existing.id }, data: { isPlatformAdmin: true } });
      console.log(`  exists : ${email}  (platform flag was missing — enabled)`);
    } else {
      console.log(`  exists : ${email}`);
    }
    adminUsers.push(existing);
  }
  const primary = adminUsers[0] ?? null;

  // --- operator organization -------------------------------------------------
  console.log('\nOperator organization');
  let org = await prisma.organization.findUnique({ where: { slug: ownerOrgSlug } });
  let orgCreated = false;
  if (org) {
    console.log(`  exists : ${org.name} (${org.slug})`);
  } else {
    org = await prisma.organization.create({
      data: {
        name: ownerOrgName,
        slug: ownerOrgSlug,
        currency: 'ETB',
        calendar: 'ethiopian',
        language: 'en',
        portfolioMode: 'self_owned',
        createdById: primary?.id ?? null,
      },
    });
    orgCreated = true;
    console.log(`  created: ${org.name} (${org.slug})`);
  }
  const orgId = org.id;

  // Hidden "self" owner every self-owned portfolio needs (mirrors signup).
  const landlord = await prisma.owner.findFirst({ where: { organizationId: orgId, defaultKey: 'self' } });
  if (!landlord) {
    await prisma.owner.create({
      data: {
        organizationId: orgId,
        name: primary?.fullName ?? ownerOrgName,
        email: primary?.email,
        defaultKey: 'self',
      },
    });
  }

  // Settings as rows (create-if-missing so a seed-prod-created org converges
  // too; existing values are never overwritten).
  const settings: [string, unknown][] = [
    ...Object.entries(DEFAULT_ORG_SETTINGS).filter(
      ([key]) => !['currency', 'defaultCalendar', 'defaultLanguage'].includes(key),
    ),
    ['onboardingStatus', 'complete'],
  ];
  for (const [key, value] of settings) {
    await prisma.organizationSetting.upsert({
      where: { organizationId_key: { organizationId: orgId, key } },
      create: {
        organizationId: orgId,
        key,
        value: value as never,
        updatedById: primary?.id ?? null,
      },
      update: {},
    });
  }

  // Memberships: attach existing operator accounts that have no organization
  // yet (one account, one organization — an account that already belongs
  // somewhere is never moved, mirroring seed-prod.ts).
  for (const admin of adminUsers) {
    const membership = await prisma.membership.findFirst({
      where: { userId: admin.id },
      include: { organization: true },
    });
    if (membership) {
      if (membership.organizationId === orgId) {
        console.log(`  member : ${admin.email} — already in ${org!.name}`);
      } else {
        console.log(`  skip   : ${admin.email} already belongs to "${membership.organization.name}" — left as-is`);
      }
      continue;
    }
    await prisma.membership.create({
      data: {
        organizationId: orgId,
        userId: admin.id,
        role: 'owner_admin',
        status: 'active',
        acceptedAt: new Date(),
      },
    });
    console.log(`  member : ${admin.email} — owner_admin of ${org!.name}`);
  }

  // Internal Growth subscription (create-if-missing, priced null like seed-prod).
  const existingSub = await prisma.subscription.findUnique({ where: { organizationId: orgId } });
  if (!existingSub) {
    await prisma.subscription.create({
      data: {
        organizationId: orgId,
        plan: 'growth',
        status: 'active',
        unitLimit: PLAN_DEFS.growth.unitLimit,
        priceMonthlyMinor: null,
        currency: 'ETB',
        periodStart: new Date(),
        notes: 'Operator organization — internal, not billed (seeded by prisma/seed-content.ts).',
      },
    });
    console.log('  subscription: growth (active, internal — no price, up to 200 units)');
  } else {
    console.log(`  subscription exists (${existingSub.plan}) — left as-is`);
  }

  const actorUser =
    primary ??
    (await prisma.membership.findFirst({
      where: { organizationId: orgId, role: 'owner_admin', status: 'active' },
      include: { user: true },
    }))?.user ??
    null;

  // --- Phase A: the portfolio (guarded, one transaction) ---------------------
  console.log('\nPortfolio');
  const propertyCount = await prisma.property.count({ where: { organizationId: orgId, deletedAt: null } });
  if (propertyCount > 0) {
    console.log(
      `  exists : ${propertyCount} propert${propertyCount === 1 ? 'y' : 'ies'} already in ${org!.name} — left as-is (this seed never touches existing content)`,
    );
    // A portfolio exists, so the onboarding banner is obsolete.
    const key = { organizationId_key: { organizationId: orgId, key: 'onboardingStatus' } };
    const state = await prisma.organizationSetting.findUnique({ where: key });
    if (state?.value === 'portfolio_pending') {
      await prisma.organizationSetting.update({
        where: key,
        data: { value: 'complete', updatedById: actorUser?.id ?? null },
      });
    }
  } else {
    await createPortfolio(orgId, actorUser?.id ?? null);
    const units = await prisma.unit.count({ where: { organizationId: orgId, deletedAt: null } });
    console.log(`  created: ${PROPERTIES.length} properties, ${units} units (Addis Ababa, Ethiopian-calendar billing)`);
  }

  // --- Phase B: ledger history, enrolments, notifications --------------------
  console.log('\nLedger history (idempotent — re-runs resume, never double-credit)');
  await seedLedgerHistory(orgId, actorUser?.id ?? null);
  await enrollAndNotify(orgId, actorUser?.id ?? null);

  // --- summary ---------------------------------------------------------------
  const [leaseCount, tenantCount, chargeCount, paymentCount, workOrderCount, noticeCount] = await Promise.all([
    prisma.lease.count({ where: { organizationId: orgId } }),
    prisma.tenant.count({ where: { organizationId: orgId, deletedAt: null } }),
    prisma.charge.count({ where: { organizationId: orgId } }),
    prisma.payment.count({ where: { organizationId: orgId } }),
    prisma.workOrder.count({ where: { organizationId: orgId } }),
    prisma.notice.count({ where: { organizationId: orgId, deletedAt: null } }),
  ]);
  console.log(
    [
      '',
      'Content seed complete.',
      `  Organization : ${org!.name} (${ownerOrgSlug})${orgCreated ? ' — created' : ''}`,
      `  Portfolio    : ${propertyCount > 0 ? propertyCount : PROPERTIES.length} properties, ${leaseCount} leases (active, pending, ended; quarterly commercial, one escalating)`,
      `  Tenants      : ${tenantCount} (all portal-enrolled for OTP login)`,
      `  Ledger       : ${chargeCount} charges, ${paymentCount} payments across 13 Ethiopian periods`,
      '                 behaviours: reliable payers, a late payer, partial payers, one tenant in arrears',
      `  Operations   : ${workOrderCount} work orders, ${VENDORS.length} vendors, ${noticeCount} notices`,
      '  No accounts or passwords are created here — operators sign in via',
      '  prisma/seed-prod.ts (README §3a) or the signup flow.',
      '  All names, phone numbers, employers and ID numbers are synthetic.',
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
