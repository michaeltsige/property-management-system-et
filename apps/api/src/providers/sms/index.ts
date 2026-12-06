/**
 * SMS provider interface.
 *
 * Templates are translation keys resolved through `@pms/i18n` in the recipient's
 * own language, so an Amharic-speaking tenant gets Amharic SMS while the manager's
 * UI stays in English. Every message is logged to the `Notification` table with its
 * status, so the queue is visible even when the provider is a mock.
 */

import { createTranslator, type TranslationKey, type TranslationOverride } from '@pms/i18n';
import type { LanguageCode } from '@pms/calendar';

import { getConfig } from '../../config.js';
import { logger } from '../../lib/logger.js';

export interface SmsMessage {
  to: string;
  /** Translation key, not literal text: the text is resolved per recipient language. */
  templateKey: TranslationKey;
  values?: Record<string, string | number>;
  language: LanguageCode;
  overrides?: readonly TranslationOverride[];
}

export interface SmsSendResult {
  providerRef: string;
  status: 'sent' | 'failed' | 'queued';
  detail?: string;
}

export interface SmsProvider {
  readonly name: string;
  isConfigured(): boolean;
  send(message: SmsMessage): Promise<SmsSendResult>;
}

/** Render the final text for a message (kept separate so it can be unit tested). */
export function renderSmsBody(message: SmsMessage): string {
  const translator = createTranslator({ language: message.language, overrides: message.overrides ?? [] });
  return translator.t(message.templateKey, message.values ?? {});
}

export class MockSmsProvider implements SmsProvider {
  readonly name = 'mock';
  readonly outbox: { to: string; body: string; language: LanguageCode; at: Date }[] = [];

  isConfigured(): boolean {
    return true;
  }

  async send(message: SmsMessage): Promise<SmsSendResult> {
    const body = renderSmsBody(message);
    this.outbox.push({ to: message.to, body, language: message.language, at: new Date() });
    if (getConfig().isDevelopment) {
      // Demo affordance: in dev there is no real phone, so the code must be
      // readable somewhere. Production never logs message bodies.
      logger.info({ to: message.to, body }, 'DEV demo: mock SMS body');
    } else {
      logger.info(
        { to: message.to, language: message.language, template: message.templateKey },
        'mock SMS captured (body not logged: it may contain personal data)',
      );
    }
    return { providerRef: `MOCK-SMS-${this.outbox.length}`, status: 'sent' };
  }
}

/**
 * SMSEthiopia (https://smsethiopia.com) v2 send adapter.
 *
 * Contract confirmed against the live API reference (docs/REFERENCES.md):
 * POST {base}/api/v2/sms/send with the `KEY: <api key>` header and a JSON body
 * `{msisdn, text}`; msisdn is `2519XXXXXXXX` — 12 digits, no `+`; the sender
 * identity is NOT a request field: each API key belongs to one campaign whose
 * (approved) Sender ID is stamped on every message. A 200 reply carries the
 * real message id (ULID) which becomes the Notification row's providerRef.
 *
 * Delivery is asynchronous: `sent: true` means accepted for delivery, not
 * delivered. Status lookup (GET /api/v2/sms/{id}) and delivery webhooks exist
 * but are deliberately not used — the OTP's usefulness decays in minutes, so
 * "accepted" plus a 10-minute server-side code TTL is the honest signal.
 */
export class SmsEthiopiaProvider implements SmsProvider {
  readonly name = 'sms-ethiopia';

  /** The documented API host; overridable so tests can point at a stub server. */
  private readonly baseUrl: string;

  constructor(baseUrl = 'https://smsethiopia.com') {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  isConfigured(): boolean {
    return Boolean(getConfig().SMS_API_KEY);
  }

  /**
   * `+251911234567` (E.164, how the schema normalises phones) → `251911234567`.
   * The gateway's msisdn contract is stricter than the app's phone schema: it
   * only accepts 2519… numbers, so a 2517… (Safaricom) number fails locally
   * with a clear message instead of a round trip for a guaranteed 10000.
   */
  static msisdnFrom(phone: string): string | null {
    const digits = phone.replace(/[\s()-]/g, '');
    const match = /^\+?(2519\d{8})$/.exec(digits);
    return match ? match[1]! : null;
  }

  async send(message: SmsMessage): Promise<SmsSendResult> {
    const config = getConfig();
    if (!config.SMS_API_KEY) {
      return {
        providerRef: 'not-sent',
        status: 'failed',
        detail: 'SMS_API_KEY is required (set SMS_PROVIDER=sms-ethiopia and add the key)',
      };
    }

    const msisdn = SmsEthiopiaProvider.msisdnFrom(message.to);
    if (!msisdn) {
      return {
        providerRef: 'not-sent',
        status: 'failed',
        detail:
          `SMSEthiopia only delivers to 2519… mobile numbers (msisdn contract); "${message.to}" is not one. ` +
          'Verify the tenant\u2019s phone on the unit record.',
      };
    }

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/api/v2/sms/send`, {
        method: 'POST',
        headers: { KEY: config.SMS_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ msisdn, text: renderSmsBody(message) }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      return {
        providerRef: 'not-sent',
        status: 'failed',
        detail: `SMSEthiopia request failed: ${String(error)}`,
      };
    }

    if (!response.ok) {
      return { providerRef: 'not-sent', status: 'failed', detail: await describeApiError(response) };
    }

    const payload = (await response.json().catch(() => ({}))) as {
      sent?: boolean;
      id?: string;
      status?: string;
    };
    if (payload.sent !== true) {
      // The documented success body always carries sent:true; anything else
      // is an undocumented shape and is not worth pretending succeeded.
      return {
        providerRef: 'not-sent',
        status: 'failed',
        detail: `SMSEthiopia returned an unexpected body: ${JSON.stringify(payload).slice(0, 200)}`,
      };
    }
    // The ULID is the correlation id for status lookups and delivery reports.
    return { providerRef: payload.id ?? 'sms-ethiopia-ok', status: 'sent' };
  }
}

/**
 * Turn a non-2xx reply into one honest detail line. Two documented 400 shapes
 * exist — the business error `{"error_message": "… Error Code :: 10005"}` and
 * the field-keyed `{"msisdn": "msisdn is mandatory"}` — plus 401 (key
 * missing/invalid), 429 (per-account rate limit) and 5xx. Never retry here:
 * the notification row records the failure, and the human resends.
 */
async function describeApiError(response: Response): Promise<string> {
  const body = await response.text().catch(() => '');
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(body) as Record<string, unknown>;
  } catch {
    // Not JSON (or empty): fall through with the raw text.
  }
  if (typeof parsed.error_message === 'string' && parsed.error_message) {
    return `SMSEthiopia rejected the message (HTTP ${response.status}): ${parsed.error_message}`;
  }
  const fieldErrors = Object.entries(parsed)
    .filter(([key, value]) => key !== 'error_message' && typeof value === 'string')
    .map(([key, value]) => `${key}: ${value}`);
  if (fieldErrors.length > 0) {
    return `SMSEthiopia rejected the message (HTTP ${response.status}): ${fieldErrors.join('; ')}`;
  }
  return `SMSEthiopia call failed (HTTP ${response.status})${body ? `: ${body.slice(0, 200)}` : ''}`;
}

export const mockSmsProvider = new MockSmsProvider();

export function getSmsProvider(): SmsProvider {
  const config = getConfig();
  // SMS_API_URL overrides the documented host (tests, a self-hosted relay);
  // the sender identity never travels in requests — it is a property of the
  // campaign the key belongs to, configured in the SMSEthiopia console.
  return config.SMS_PROVIDER === 'sms-ethiopia'
    ? new SmsEthiopiaProvider(config.SMS_API_URL || undefined)
    : mockSmsProvider;
}
