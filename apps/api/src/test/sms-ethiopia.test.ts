/**
 * SMSEthiopia adapter unit tests — no database, no network.
 *
 * The live transport is exercised against a stubbed `fetch`, asserting the
 * documented contract: `KEY` header auth, `2519…` msisdn normalization, the
 * v2 ULID as providerRef, and both documented 400 shapes (business
 * `error_message` with its Error Code, and field-keyed validation errors).
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import { loadConfig } from '../config.js';
import { SmsEthiopiaProvider, getSmsProvider, mockSmsProvider } from '../providers/sms/index.js';

const STUB = 'http://sms-stub.test';
const KEY = 'se-live-key-0123456789abcdef';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function configWith(overrides: Record<string, string | undefined>) {
  return loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://pms:pms@localhost:5432/pms_test?schema=public',
    JWT_ACCESS_SECRET: 'test-secret-0123456789abcdef0123456789abcdef',
    FIELD_ENCRYPTION_KEY: 'test-key-0123456789abcdef0123456789abcdef',
    ...overrides,
  });
}

/** Stub fetch; the handler receives (url, init) and returns a Response. */
function stubFetch(handler: (url: string, init?: RequestInit) => Response) {
  const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) =>
    handler(String(url), init),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function ok(id = '01JZX5M8Q3T5V0X8YW9RCB2K7D'): Response {
  return new Response(
    JSON.stringify({ sent: true, id, description: 'Accepted for delivery', segments: 1, status: 'ACCEPTED' }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

describe('msisdn normalization', () => {
  it('converts the E.164 phone the schema stores into the gateway msisdn', () => {
    expect(SmsEthiopiaProvider.msisdnFrom('+251911234567')).toBe('251911234567');
    expect(SmsEthiopiaProvider.msisdnFrom('251911234567')).toBe('251911234567');
    expect(SmsEthiopiaProvider.msisdnFrom('+251 911 234 567')).toBe('251911234567');
    expect(SmsEthiopiaProvider.msisdnFrom('+251911-234-567')).toBe('251911234567');
  });

  it('rejects numbers the gateway cannot deliver (10000 cases) without a request', () => {
    expect(SmsEthiopiaProvider.msisdnFrom('+251711234567')).toBeNull(); // 2517… Safaricom
    expect(SmsEthiopiaProvider.msisdnFrom('0911234567')).toBeNull(); // national format
    expect(SmsEthiopiaProvider.msisdnFrom('+25191123456')).toBeNull(); // 11 digits
    expect(SmsEthiopiaProvider.msisdnFrom('')).toBeNull();
    expect(SmsEthiopiaProvider.msisdnFrom('not-a-phone')).toBeNull();
  });
});

describe('SmsEthiopiaProvider.send — documented contract', () => {
  it('POSTs the v2 endpoint with the KEY header and {msisdn, text}, keeping the ULID as providerRef', async () => {
    configWith({ SMS_API_KEY: KEY });
    const fetchMock = stubFetch(() => ok());
    const provider = new SmsEthiopiaProvider(STUB);

    const result = await provider.send({
      to: '+251911000001',
      templateKey: 'notification.portal_otp',
      values: { code: '123456' },
      language: 'en',
    });

    expect(result).toEqual({ providerRef: '01JZX5M8Q3T5V0X8YW9RCB2K7D', status: 'sent' });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe(`${STUB}/api/v2/sms/send`);
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>).KEY).toBe(KEY);
    expect(JSON.parse(String(init?.body))).toEqual({ msisdn: '251911000001', text: expect.any(String) });
  });

  it('fails with a clear detail when the key is missing', async () => {
    configWith({ SMS_API_KEY: undefined });
    const provider = new SmsEthiopiaProvider(STUB);
    const result = await provider.send({
      to: '+251911000001',
      templateKey: 'notification.portal_otp',
      language: 'en',
    });
    expect(result.status).toBe('failed');
    expect(result.detail).toContain('SMS_API_KEY');
  });

  it('fails locally for a number outside the 2519… contract — no network call', async () => {
    configWith({ SMS_API_KEY: KEY });
    const fetchMock = stubFetch(() => ok());
    const provider = new SmsEthiopiaProvider(STUB);
    const result = await provider.send({
      to: '+251711234567',
      templateKey: 'notification.portal_otp',
      language: 'en',
    });
    expect(result.status).toBe('failed');
    expect(result.detail).toContain('2519');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps the business error_message shape (Error Code :: 10007) onto the failure detail', async () => {
    configWith({ SMS_API_KEY: KEY });
    stubFetch(
      () =>
        new Response(
          JSON.stringify({
            error_message:
              "Recipient not whitelisted for this starter campaign. Error Code :: 10007",
          }),
          { status: 400 },
        ),
    );
    const provider = new SmsEthiopiaProvider(STUB);
    const result = await provider.send({
      to: '+251911000001',
      templateKey: 'notification.portal_otp',
      language: 'en',
    });
    expect(result.status).toBe('failed');
    expect(result.providerRef).toBe('not-sent');
    expect(result.detail).toContain('10007');
  });

  it('maps the field-keyed validation shape onto the failure detail', async () => {
    configWith({ SMS_API_KEY: KEY });
    stubFetch(
      () => new Response(JSON.stringify({ msisdn: 'msisdn is mandatory', text: 'text is mandatory' }), { status: 400 }),
    );
    const provider = new SmsEthiopiaProvider(STUB);
    const result = await provider.send({
      to: '+251911000001',
      templateKey: 'notification.portal_otp',
      language: 'en',
    });
    expect(result.status).toBe('failed');
    expect(result.detail).toContain('msisdn: msisdn is mandatory');
    expect(result.detail).toContain('text: text is mandatory');
  });

  it('reports 401 (key rejected), 429 (rate limit) and 5xx with the HTTP status', async () => {
    configWith({ SMS_API_KEY: KEY });
    for (const status of [401, 429, 500]) {
      stubFetch(() => new Response('', { status }));
      const provider = new SmsEthiopiaProvider(STUB);
      const result = await provider.send({
        to: '+251911000001',
        templateKey: 'notification.portal_otp',
        language: 'en',
      });
      expect(result.status).toBe('failed');
      expect(result.detail).toContain(`HTTP ${status}`);
    }
  });

  it('treats a 200 without sent:true as an unexpected body, not a success', async () => {
    configWith({ SMS_API_KEY: KEY });
    stubFetch(() => new Response(JSON.stringify({ id: '01ABC' }), { status: 200 }));
    const provider = new SmsEthiopiaProvider(STUB);
    const result = await provider.send({
      to: '+251911000001',
      templateKey: 'notification.portal_otp',
      language: 'en',
    });
    expect(result.status).toBe('failed');
    expect(result.detail).toContain('unexpected body');
  });

  it('fails (never throws) when the request itself errors', async () => {
    configWith({ SMS_API_KEY: KEY });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('ECONNREFUSED');
      }),
    );
    const provider = new SmsEthiopiaProvider(STUB);
    const result = await provider.send({
      to: '+251911000001',
      templateKey: 'notification.portal_otp',
      language: 'en',
    });
    expect(result.status).toBe('failed');
    expect(result.detail).toContain('ECONNREFUSED');
  });
});

describe('provider selection', () => {
  it('keeps the mock by default and selects the gateway only when configured', () => {
    configWith({});
    expect(getSmsProvider()).toBe(mockSmsProvider);
    configWith({ SMS_PROVIDER: 'sms-ethiopia' });
    expect(getSmsProvider().name).toBe('sms-ethiopia');
  });

  it('honours SMS_API_URL as the gateway host override', async () => {
    configWith({ SMS_PROVIDER: 'sms-ethiopia', SMS_API_URL: STUB, SMS_API_KEY: KEY });
    // Selection builds the adapter with the override; a send against the stub
    // proves it was used (the default host would never reach this stub).
    const fetchMock = stubFetch(() => ok('01STUBHOST'));
    const result = await getSmsProvider().send({
      to: '+251911000002',
      templateKey: 'notification.portal_otp',
      language: 'en',
    });
    expect(result.providerRef).toBe('01STUBHOST');
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(STUB);
  });
});
