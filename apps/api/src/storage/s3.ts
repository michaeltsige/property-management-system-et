/**
 * S3-compatible storage driver — one adapter, three stores (ADR-0041).
 *
 * The same `StorageDriver` contract as the local-disk driver, spoken to any
 * S3-compatible object store: MinIO (self-hosted, docker on the same VPS),
 * Cloudflare R2 (https://<account>.r2.cloudflarestorage.com) and AWS S3
 * (S3_ENDPOINT empty). Switching is env-only: the key layout is identical
 * between the drivers (`<orgId>/<date>/<uuid>.<ext>`), so moving the blobs
 * is one copy into the bucket root and the DB rows keep working.
 *
 * Requests are signed AWS SigV4 with Node's own crypto — the AWS SDKs
 * (three megabytes of transitive dependencies) are deliberately not on the
 * dependency tree for four calls (PUT/GET/HEAD/DELETE) against a published
 * signing spec. Path-style addressing is used everywhere: MinIO requires it,
 * R2 supports it, and AWS S3 accepts it for existing buckets.
 *
 * Security model is unchanged from the local driver: files are never served
 * from a public bucket URL. Reads stream back through the same authenticated
 * `/api/v1` endpoints — the object store is as invisible to the browser as
 * the disk was.
 */

import { createHash, createHmac } from 'node:crypto';
import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';

import { getConfig } from '../config.js';
import { notFound, providerError } from '../lib/errors.js';
import { buildStorageKey, prepareUploadBuffer, type StorageDriver, type StoredFile } from './index.js';

export interface S3StorageOptions {
  /** API endpoint, e.g. `http://minio:9000` or `https://<account>.r2.cloudflarestorage.com`. */
  endpoint: string;
  bucket: string;
  /** R2 and MinIO accept `auto`; AWS S3 needs the real region. */
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}

/** RFC 3986 percent-encoding for one path segment (slashes are separators). */
function encodeSegment(segment: string): string {
  // encodeURIComponent leaves RFC 3986 unreserved characters alone; S3's spec
  // additionally encodes ! * ' ( ) which encodeURIComponent passes through.
  return encodeURIComponent(segment).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`,
  );
}

function sha256Hex(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

const EMPTY_BODY_SHA256 = sha256Hex('');

export class S3StorageDriver implements StorageDriver {
  readonly name = 's3' as const;

  private readonly endpoint: string;
  private readonly bucket: string;
  private readonly region: string;
  private readonly accessKeyId: string;
  private readonly secretAccessKey: string;

  constructor(options: S3StorageOptions) {
    this.endpoint = options.endpoint.replace(/\/+$/, '');
    this.bucket = options.bucket;
    this.region = options.region || 'auto';
    this.accessKeyId = options.accessKeyId;
    this.secretAccessKey = options.secretAccessKey;
  }

  /**
   * Sign and send one object-store request. Adds a 30 s timeout — except for
   * streaming reads, where the client's own pace (and the 10 MB cap) is the
   * natural limit and a fixed timer would cut legitimate downloads mid-flight.
   */
  private async signedFetch(
    method: 'GET' | 'HEAD' | 'PUT' | 'DELETE',
    key: string,
    options: { body?: Buffer; timeoutMs?: number } = {},
  ): Promise<Response> {
    const url = new URL(
      `${this.endpoint}/${this.bucket}/${key.split('/').map(encodeSegment).join('/')}`,
    );
    const amzDate = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); // 20261206T083817Z
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = options.body ? sha256Hex(options.body) : EMPTY_BODY_SHA256;

    const canonicalHeaders =
      `host:${url.host}\n` + `x-amz-content-sha256:${payloadHash}\n` + `x-amz-date:${amzDate}\n`;
    const canonicalRequest = [
      method,
      url.pathname, // already percent-encoded per segment
      '', // no query string in any call this driver makes
      canonicalHeaders,
      'host;x-amz-content-sha256;x-amz-date',
      payloadHash,
    ].join('\n');

    const scope = `${dateStamp}/${this.region}/s3/aws4_request`;
    const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');

    const signingKey = hmac(
      hmac(hmac(hmac(`AWS4${this.secretAccessKey}`, dateStamp), this.region), 's3'),
      'aws4_request',
    );
    const signature = createHmac('sha256', signingKey).update(stringToSign, 'utf8').digest('hex');

    const headers: Record<string, string> = {
      Host: url.host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      Authorization:
        `AWS4-HMAC-SHA256 Credential=${this.accessKeyId}/${scope}, ` +
        `SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=${signature}`,
    };
    if (options.body !== undefined && method === 'PUT') {
      headers['Content-Type'] = 'application/octet-stream';
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers,
        body: options.body,
        signal: options.timeoutMs === undefined ? undefined : AbortSignal.timeout(options.timeoutMs),
      });
    } catch (error) {
      // Network/timeout: not the user's fault, and not a missing file — a
      // provider outage surfaces as PROVIDER_ERROR, never as a fake 404.
      throw providerError(`Object store request failed: ${String(error)}`);
    }
    return response;
  }

  async save(params: {
    organizationId: string;
    filename: string;
    mimeType: string;
    data: Buffer | Readable;
    maxBytes?: number;
  }): Promise<StoredFile> {
    const maxBytes = params.maxBytes ?? getConfig().MAX_UPLOAD_BYTES;
    const { buffer, mimeType } = await prepareUploadBuffer(params, maxBytes);
    const key = buildStorageKey(params);

    const response = await this.signedFetch('PUT', key, { body: buffer, timeoutMs: 30_000 });
    if (!response.ok) {
      throw providerError(
        `Object store upload failed (HTTP ${response.status})`,
        { key },
        await errorDetail(response),
      );
    }
    return {
      driver: 's3',
      key,
      sizeBytes: buffer.byteLength,
      mimeType,
      checksumSha256: sha256Hex(buffer),
    };
  }

  async read(key: string): Promise<Buffer> {
    const response = await this.signedFetch('GET', key, { timeoutMs: 30_000 });
    if (response.status === 404) throw notFound('File not found');
    if (!response.ok) {
      throw providerError(`Object store read failed (HTTP ${response.status})`, { key }, await errorDetail(response));
    }
    return Buffer.from(await response.arrayBuffer());
  }

  async stream(key: string): Promise<Readable> {
    // No fixed timeout: streams back at the client's pace through the same
    // authenticated endpoint as the local driver (see module doc).
    const response = await this.signedFetch('GET', key);
    if (response.status === 404) throw notFound('File not found');
    if (!response.ok) {
      throw providerError(`Object store read failed (HTTP ${response.status})`, { key }, await errorDetail(response));
    }
    if (!response.body) throw providerError('Object store returned an empty body');
    return Readable.fromWeb(response.body as WebReadableStream);
  }

  async delete(key: string): Promise<void> {
    const response = await this.signedFetch('DELETE', key, { timeoutMs: 30_000 });
    // 2xx or 404 — both end with the object gone, which is all delete promises.
    if (!response.ok && response.status !== 404) {
      throw providerError(`Object store delete failed (HTTP ${response.status})`, { key }, await errorDetail(response));
    }
  }

  async exists(key: string): Promise<boolean> {
    const response = await this.signedFetch('HEAD', key, { timeoutMs: 30_000 });
    if (response.ok) return true;
    // 404 is the plain "missing"; S3 answers 403 for a missing key when the
    // key carries no s3:ListBucket permission — same answer, never an error,
    // so a read-only bucket works for exists() too.
    if (response.status === 404 || response.status === 403) return false;
    throw providerError(`Object store check failed (HTTP ${response.status})`, { key }, await errorDetail(response));
  }
}

/** First ~200 chars of an S3 XML error body, for the log only (never the client). */
async function errorDetail(response: Response): Promise<string> {
  const text = await response.text().catch(() => '');
  return text.slice(0, 200);
}
