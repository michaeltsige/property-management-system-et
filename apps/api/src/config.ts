/**
 * Environment configuration.
 *
 * Rules: secrets only come from the environment, every required variable is
 * validated at startup (fail fast, never "undefined at runtime three hours
 * later"), and nothing here is ever logged. `.env` is git-ignored; `.env.example`
 * documents every variable.
 */

import { existsSync } from 'node:fs';

import { config as loadEnv } from 'dotenv';
import { z } from 'zod';

/**
 * `.env` supplies local development values; real environments set the variables
 * themselves. dotenv never overrides a value that is already present, so this is
 * safe everywhere, and CI/production never depend on a file existing.
 *
 * Two locations are supported: `apps/api/.env` (when working inside the app) and
 * the repository root `.env` (what `docs/LOCAL_DEV.md` tells developers to create).
 * The app-level file is read first, so it can override a shared root value.
 */
for (const candidate of ['../.env', '../../../.env']) {
  const path = new URL(candidate, import.meta.url).pathname;
  if (existsSync(path)) loadEnv({ path });
}

const booleanish = z
  .union([z.boolean(), z.string()])
  .transform((value) =>
    typeof value === 'boolean' ? value : ['1', 'true', 'yes', 'on'].includes(value.toLowerCase()),
  );

/**
 * Optional URL that may be left empty in `.env` — an empty (or whitespace-only)
 * string counts as unset. `.env.example` ships several of these empty (e.g.
 * `CHAPA_BASE_URL=`), and a plain `.optional()` rejects the empty string as an
 * invalid URL, crashing every fresh clone that copied the example verbatim.
 */
const optionalUrl = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().url().optional(),
);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  // Container platforms inject the listen port as PORT (Heroku/Render/Cloud Run
  // style); API_PORT stays the explicit override and 4000 the local default.
  API_PORT: z.preprocess(
    (v) => v ?? process.env.PORT,
    z.coerce.number().int().min(1).max(65535).default(4000),
  ),
  API_HOST: z.string().default('0.0.0.0'),
  API_PUBLIC_URL: optionalUrl,
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  // Explicit origin providers send the payer back to after a portal checkout.
  // Defaults to CORS_ORIGINS[0]; set it when the public URL differs from the
  // first CORS entry (proxies, custom domains, separate portal host).
  PORTAL_RETURN_ORIGIN: optionalUrl,
  // Origin emails link back to (accept-invite). Defaults to CORS_ORIGINS[0],
  // which is the web app in every normal deployment; set it when the web app
  // lives on a different host than the first CORS entry.
  WEB_APP_ORIGIN: optionalUrl,
  /** Public root domain; each organization lives at `slug.ROOT_DOMAIN`. */
  ROOT_DOMAIN: z.string().trim().toLowerCase().min(1).default('localhost'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  TEST_DATABASE_URL: z.string().optional(),

  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  /**
   * Optional and unused today: refresh tokens are opaque random strings stored
   * as SHA-256 hashes, so they need no signing secret. Kept in the schema so a
   * future HMAC-signed refresh rollout is a code change, not an env migration;
   * existing .env files that already carry it stay valid.
   */
  JWT_REFRESH_SECRET: z.string().min(32).optional(),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).default(900),
  JWT_REFRESH_TTL_SECONDS: z.coerce.number().int().min(3600).default(2592000),
  PLATFORM_ADMIN_EMAILS: z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean),
    ),

  /** AES-256-GCM key for fields that must be encrypted at rest (tenant ID numbers). */
  FIELD_ENCRYPTION_KEY: z.string().min(32, 'FIELD_ENCRYPTION_KEY must be at least 32 characters'),

  JOBS_ENABLED: booleanish.default(true),
  WORKER_CRON_CHARGE_GENERATION: z.string().default('0 2 * * *'),
  WORKER_CRON_OVERDUE_SWEEP: z.string().default('30 2 * * *'),

  PAYMENT_PROVIDER: z.enum(['mock', 'telebirr', 'chapa']).default('mock'),
  // SMSEthiopia gateway (https://smsethiopia.com). The key is issued per
  // campaign in the SMSEthiopia console; the campaign's Sender ID applies
  // automatically, so there is no sender-name variable.
  SMS_PROVIDER: z.enum(['mock', 'sms-ethiopia']).default('mock'),
  // Email delivery. 'resend' uses the Resend HTTP API (free tier: 3,000
  // emails/month, 100/day — resend.com). 'mock' logs bodies in development and
  // records provider refs on notifications without delivering anything.
  EMAIL_PROVIDER: z.enum(['mock', 'resend']).default('mock'),
  RESEND_API_KEY: z.string().optional(),
  // Resend requires a From address; the shared onboarding sender only delivers
  // to the account owner's own inbox until a real domain is verified.
  EMAIL_FROM: z.string().default('Property Management <onboarding@resend.dev>'),
  CHAPA_SECRET_KEY: z.string().optional(),
  CHAPA_WEBHOOK_SECRET: z.string().optional(),
  // Live API base URL override. Empty means the documented default for the
  // key format: https://api.chapa.co/v1 (classic CHASECK… keys) or
  // https://api.chapa.global/v2 (newer CHAPA_TEST_… "Private Key" keys) —
  // the adapter picks the surface from the key prefix.
  CHAPA_BASE_URL: optionalUrl,
  TELEBIRR_APP_ID: z.string().optional(),
  TELEBIRR_APP_KEY: z.string().optional(),
  TELEBIRR_PUBLIC_KEY: z.string().optional(),
  TELEBIRR_PRIVATE_KEY: z.string().optional(),
  TELEBIRR_SHORT_CODE: z.string().optional(),
  // Base-URL override for the SMSEthiopia API host (tests, a self-hosted
  // relay). Empty/absent uses the documented https://smsethiopia.com.
  SMS_API_URL: z.string().optional(),
  SMS_API_KEY: z.string().optional(),

  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('./storage'),
  MAX_UPLOAD_BYTES: z.coerce
    .number()
    .int()
    .min(1024)
    .default(10 * 1024 * 1024),

  // S3-compatible object store (ADR-0041) — MinIO, Cloudflare R2 or AWS S3.
  // Empty S3_ENDPOINT means AWS S3 proper; 'auto' region works on R2/MinIO.
  // The bucket must already exist — the driver never creates it.
  S3_ENDPOINT: z.string().optional(),
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().default('auto'),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),

  RATE_LIMIT_AUTH_WINDOW_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .default(15 * 60 * 1000),
  RATE_LIMIT_AUTH_MAX: z.coerce.number().int().min(1).default(20),

  // Global per-IP budget for the whole authenticated API. Generous on purpose:
  // it exists to shed abusive traffic and runaway clients, not to shape normal
  // usage (the web app polls lists and a busy office shares one IP).
  RATE_LIMIT_API_WINDOW_MS: z.coerce.number().int().min(1000).default(60 * 1000),
  RATE_LIMIT_API_MAX: z.coerce.number().int().min(10).default(600),
});

export type AppConfig = z.infer<typeof envSchema> & {
  isProduction: boolean;
  isTest: boolean;
  isDevelopment: boolean;
};

let cached: AppConfig | null = null;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}\n\nSee .env.example for the full list.`);
  }
  const config: AppConfig = {
    ...parsed.data,
    isProduction: parsed.data.NODE_ENV === 'production',
    isTest: parsed.data.NODE_ENV === 'test',
    isDevelopment: parsed.data.NODE_ENV === 'development',
  };
  cached = config;
  return config;
}

export function getConfig(): AppConfig {
  if (!cached) return loadConfig();
  return cached;
}

/**
 * The origin emails link back to (accept-invite links). CORS_ORIGINS[0] is the
 * web app origin in every normal deployment, so the explicit variable is only
 * needed when the two diverge.
 */
export function webAppOrigin(config: AppConfig = getConfig()): string {
  return config.WEB_APP_ORIGIN ?? config.CORS_ORIGINS[0] ?? 'http://localhost:3000';
}

/**
 * The public root domain every organization workspace hangs off. Organizations
 * live at `slug.ROOT_DOMAIN` (`acme.rentalo.et`, `acme.localhost` in
 * development); the bare domain and `www` serve the marketing page.
 */
export function orgRootDomain(config: AppConfig = getConfig()): string {
  return config.ROOT_DOMAIN;
}

/**
 * The web address of an organization's workspace: same scheme, port and
 * deployment as the main web app, with `slug.` prefixed to the root domain.
 * `http://localhost:3000` + `acme` + `localhost` becomes
 * `http://acme.localhost:3000`; `https://rentalo.et` + `acme` becomes
 * `https://acme.rentalo.et`.
 */
export function organizationWebUrl(
  slug: string,
  config: AppConfig = getConfig(),
  origin = webAppOrigin(config),
): string {
  const root = orgRootDomain(config).toLowerCase();
  const url = new URL(origin);
  const host = url.hostname.toLowerCase();
  url.hostname = host === root || host === `www.${root}` ? `${slug}.${root}` : `${slug}.${host}`;
  return url.toString().replace(/\/+$/, '');
}

/** The database URL to use, honouring the test database during tests. */
export function databaseUrl(config: AppConfig = getConfig()): string {
  if (config.isTest) {
    if (!config.TEST_DATABASE_URL) {
      throw new Error(
        'TEST_DATABASE_URL must be set when NODE_ENV=test (never point tests at the dev database)',
      );
    }
    return config.TEST_DATABASE_URL;
  }
  return config.DATABASE_URL;
}

/** Warn loudly in production when optional integrations are left on their mock. */
export function configWarnings(config: AppConfig = getConfig()): string[] {
  const warnings: string[] = [];
  if (config.isProduction) {
    // The effective provider, not the raw switch: a set CHAPA_SECRET_KEY runs
    // real Chapa even when PAYMENT_PROVIDER still says mock (credentials imply
    // intent — see platformEnvProvider in the payments registry).
    const effectiveProvider = config.CHAPA_SECRET_KEY ? 'chapa' : config.PAYMENT_PROVIDER;
    if (effectiveProvider === 'mock')
      warnings.push('PAYMENT_PROVIDER=mock in production: no real payments can be taken.');
    if (effectiveProvider === 'chapa' && !config.CHAPA_SECRET_KEY)
      warnings.push(
        'PAYMENT_PROVIDER=chapa without CHAPA_SECRET_KEY in production: online payments run through the built-in sandbox simulation.',
      );
    if (config.SMS_PROVIDER === 'mock')
      warnings.push('SMS_PROVIDER=mock in production: no SMS will actually be sent.');
    if (config.SMS_PROVIDER === 'sms-ethiopia' && !config.SMS_API_KEY)
      warnings.push(
        'SMS_PROVIDER=sms-ethiopia without SMS_API_KEY in production: portal OTP codes cannot be sent.',
      );
    if (config.EMAIL_PROVIDER === 'mock')
      warnings.push('EMAIL_PROVIDER=mock in production: no email will actually be sent.');
    if (config.EMAIL_PROVIDER === 'resend' && !config.RESEND_API_KEY)
      warnings.push(
        'EMAIL_PROVIDER=resend without RESEND_API_KEY: email sends will fail until a key is set.',
      );
    if (config.STORAGE_DRIVER === 'local')
      warnings.push('STORAGE_DRIVER=local in production: uploads are not durable or shared.');
    if (
      config.STORAGE_DRIVER === 's3' &&
      (!config.S3_BUCKET || !config.S3_ACCESS_KEY_ID || !config.S3_SECRET_ACCESS_KEY)
    )
      warnings.push(
        'STORAGE_DRIVER=s3 without S3_BUCKET/S3_ACCESS_KEY_ID/S3_SECRET_ACCESS_KEY: file uploads will fail until the S3 env is completed.',
      );
  }
  return warnings;
}
