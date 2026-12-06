/**
 * S3-compatible storage driver unit tests — no database, no network.
 *
 * The live transport is exercised against a stubbed `fetch`, asserting the
 * SigV4 wire contract (Authorization header shape, x-amz-content-sha256 over
 * the exact bytes), the shared upload gate (magic-byte sniffing wins over the
 * declared MIME), the key layout, and the honest error mapping (404 → not
 * found, never a fake 500; 403 on HEAD → false).
 */

import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { loadConfig } from '../config.js';
import { getStorageDriver, LocalStorageDriver } from '../storage/index.js';
import { S3StorageDriver } from '../storage/s3.js';

const ENDPOINT = 'http://minio:9000';
const BUCKET = 'pms-uploads';

/** A JPEG with a JFIF body: starts with the magic bytes the sniffer checks. */
const JPEG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.from('JFIF\0\u0001\u0002\u0003\u0004\u0005\u0006\u0007', 'latin1'),
]);

function configWith(overrides: Record<string, string | undefined>) {
  return loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://pms:pms@localhost:5432/pms_test?schema=public',
    JWT_ACCESS_SECRET: 'test-secret-0123456789abcdef0123456789abcdef',
    FIELD_ENCRYPTION_KEY: 'test-key-0123456789abcdef0123456789abcdef',
    ...overrides,
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function stubFetch(handler: (url: string, init?: RequestInit) => Response) {
  const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) =>
    handler(typeof url === 'string' ? url : url.toString(), init),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function driver() {
  return new S3StorageDriver({
    endpoint: ENDPOINT,
    bucket: BUCKET,
    region: 'auto',
    accessKeyId: 'AKIDEXAMPLE',
    secretAccessKey: 'wJalrXUtnFEMIexample',
  });
}

describe('S3StorageDriver — SigV4 wire contract', () => {
  it('PUTs to <endpoint>/<bucket>/<key> with SigV4 headers over the exact bytes', async () => {
    configWith({});
    const fetchMock = stubFetch(() => new Response(null, { status: 200 }));
    const result = await driver().save({
      organizationId: 'org-123',
      filename: 'receipt.jpg',
      mimeType: 'image/jpeg',
      data: JPEG,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]! as [URL, RequestInit];

    // Key layout is identical to the local driver: org/date/uuid.ext.
    expect(result.driver).toBe('s3');
    expect(result.key).toMatch(/^org-123\/\d{4}-\d{2}-\d{2}\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$/);
    expect(String(url)).toBe(`${ENDPOINT}/${BUCKET}/${result.key}`);
    expect(init?.method).toBe('PUT');

    const headers = new Headers(init?.headers);
    // Authorization: SigV4 shape with our access key and the s3 scope.
    expect(headers.get('authorization')).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\/\d{8}\/auto\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/,
    );
    // The payload hash is over the exact bytes the driver sends.
    expect(headers.get('x-amz-content-sha256')).toBe(createHash('sha256').update(JPEG).digest('hex'));
    expect(init?.body).toEqual(JPEG);

    expect(result.mimeType).toBe('image/jpeg');
    expect(result.sizeBytes).toBe(JPEG.byteLength);
    expect(result.checksumSha256).toBe(createHash('sha256').update(JPEG).digest('hex'));
  });

  it('rejects uploads whose bytes do not sniff to an allowed type', async () => {
    configWith({});
    const fetchMock = stubFetch(() => new Response(null, { status: 200 }));
    await expect(
      driver().save({
        organizationId: 'org-123',
        filename: 'evil.pdf',
        mimeType: 'application/pdf',
        data: Buffer.from('definitely not a pdf'),
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('the sniffed type overrides the client-declared MIME type', async () => {
    configWith({});
    stubFetch(() => new Response(null, { status: 200 }));
    const result = await driver().save({
      organizationId: 'org-123',
      filename: 'photo.jpg',
      mimeType: 'image/png', // a phone browser guessing wrong
      data: JPEG, // ...but the bytes are JPEG
    });
    expect(result.mimeType).toBe('image/jpeg');
  });
});

describe('S3StorageDriver — reads, deletes and error mapping', () => {
  it('reads a 200 object back as the exact buffer', async () => {
    configWith({});
    const fetchMock = stubFetch(() => new Response(JPEG, { status: 200 }));
    const buffer = await driver().read('org-123/2026-12-06/x.jpg');
    expect(Buffer.compare(buffer, JPEG)).toBe(0);
    expect(String(fetchMock.mock.calls[0]![0])).toBe(`${ENDPOINT}/${BUCKET}/org-123/2026-12-06/x.jpg`);
  });

  it('maps 404 to not-found and 5xx to a provider error, never a fake 404', async () => {
    configWith({});
    stubFetch(() => new Response('not found', { status: 404 }));
    await expect(driver().read('org-123/2026-12-06/x.jpg')).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });
    stubFetch(() => new Response('<Error>InternalError</Error>', { status: 500 }));
    await expect(driver().read('org-123/2026-12-06/x.jpg')).rejects.toMatchObject({
      code: 'PROVIDER_ERROR',
    });
  });

  it('streams a 200 object back as a Node Readable', async () => {
    configWith({});
    stubFetch(() => new Response(JPEG, { status: 200 }));
    const readable = await driver().stream('org-123/2026-12-06/x.jpg');
    const chunks: Buffer[] = [];
    for await (const chunk of readable) chunks.push(Buffer.from(chunk as Uint8Array));
    expect(Buffer.concat(chunks).equals(JPEG)).toBe(true);
  });

  it('HEAD: 200 → true; 404 and 403 (no ListBucket on a missing key) → false', async () => {
    configWith({});
    stubFetch(() => new Response(null, { status: 200 }));
    await expect(driver().exists('k')).resolves.toBe(true);
    stubFetch(() => new Response(null, { status: 404 }));
    await expect(driver().exists('k')).resolves.toBe(false);
    stubFetch(() => new Response(null, { status: 403 }));
    await expect(driver().exists('k')).resolves.toBe(false);
  });

  it('delete is idempotent: both 204 and 404 resolve', async () => {
    configWith({});
    stubFetch(() => new Response(null, { status: 204 }));
    await expect(driver().delete('k')).resolves.toBeUndefined();
    stubFetch(() => new Response(null, { status: 404 }));
    await expect(driver().delete('k')).resolves.toBeUndefined();
  });
});

describe('driver selection', () => {
  it('local is the default driver; s3 is explicit and validated', () => {
    configWith({});
    expect(getStorageDriver()).toBeInstanceOf(LocalStorageDriver);

    const s3 = configWith({
      STORAGE_DRIVER: 's3',
      S3_ENDPOINT: 'http://minio:9000',
      S3_BUCKET: 'pms-uploads',
      S3_ACCESS_KEY_ID: 'ak',
      S3_SECRET_ACCESS_KEY: 'sk',
    });
    expect(s3.STORAGE_DRIVER).toBe('s3');
    expect(getStorageDriver()).toBeInstanceOf(S3StorageDriver);

    configWith({ STORAGE_DRIVER: 's3', S3_BUCKET: 'pms-uploads' });
    expect(() => getStorageDriver()).toThrow(/S3_ACCESS_KEY_ID/);
  });
});
