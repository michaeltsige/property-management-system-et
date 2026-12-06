/**
 * File storage abstraction.
 *
 * Two real drivers behind one contract: local disk (`STORAGE_DRIVER=local`,
 * the default) and any S3-compatible object store (`STORAGE_DRIVER=s3` —
 * MinIO, Cloudflare R2, AWS S3; see ./s3.ts and ADR-0041). Uploads are
 * validated for type and size before they are written, filenames are never
 * taken from user input, and files are stored under an organization-scoped path.
 */

import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import type { Readable } from 'node:stream';
import { mkdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { ALLOWED_UPLOAD_MIME_TYPES, DEFAULT_MAX_UPLOAD_BYTES } from '@pms/shared';

// Circular on purpose and harmless in ESM: index.ts uses S3StorageDriver only
// inside getStorageDriver() (runtime), while s3.ts uses the shared helpers
// exported below — neither module touches the other's bindings while loading.
import { S3StorageDriver } from './s3.js';

import { getConfig } from '../config.js';
import { badRequest, notFound } from '../lib/errors.js';

export interface StoredFile {
  driver: 'local' | 's3';
  key: string;
  sizeBytes: number;
  mimeType: string;
  checksumSha256: string;
}

export interface StorageDriver {
  readonly name: 'local' | 's3';
  save(params: {
    organizationId: string;
    filename: string;
    mimeType: string;
    data: Buffer | Readable;
    maxBytes?: number;
  }): Promise<StoredFile>;
  read(key: string): Promise<Buffer>;
  stream(key: string): Promise<Readable>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}

export const ALLOWED_MIME_TYPES = new Set<string>(ALLOWED_UPLOAD_MIME_TYPES);

/**
 * Identify a file from its leading bytes. The browser-declared MIME type is a
 * *hint*: it can be wrong (phone browsers guess), can be absent, and on a
 * malicious client it is a plain lie. The bytes do not lie.
 *
 * Returns null for anything that is not one of the supported formats — since
 * the Office formats (Word/Excel) were removed from the allowlist, every
 * legitimate upload here is a photo or a PDF and all four have signatures.
 */
export function sniffMimeType(buffer: Buffer): string | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('latin1') === 'RIFF' &&
    buffer.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('latin1') === '%PDF-') {
    return 'application/pdf';
  }
  return null;
}

export function assertUploadAllowed(
  mimeType: string,
  sizeBytes?: number,
  maxBytes = DEFAULT_MAX_UPLOAD_BYTES,
): void {
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    throw badRequest(`Unsupported file type: ${mimeType}`);
  }
  if (sizeBytes !== undefined && sizeBytes > maxBytes) {
    throw badRequest(`File is larger than the ${Math.round(maxBytes / 1024 / 1024)} MB limit`);
  }
}

export function safeExtension(filename: string): string {
  const extension = path.extname(filename).toLowerCase();
  return /^\.[a-z0-9]{1,5}$/.test(extension) ? extension : '';
}

/**
 * The storage key layout, shared by every driver: organization-scoped, dated,
 * UUID-named, with only a whitelisted extension from the user. Identical keys
 * across local disk and S3-compatible stores is what makes a later switch an
 * env-only change (ADR-0041).
 */
export function buildStorageKey(params: {
  organizationId: string;
  filename: string;
}): string {
  return [
    params.organizationId,
    new Date().toISOString().slice(0, 10),
    `${randomUUID()}${safeExtension(params.filename)}`,
  ].join('/');
}

/**
 * Shared upload gate: size + declared-MIME allowlist, then content sniffing.
 * The bytes decide what is actually stored — an unidentifiable payload (a
 * renamed .exe, a macro-carrying Office file, an empty body) is rejected
 * outright — and the sniffed type overrides whatever the client declared.
 */
export async function prepareUploadBuffer(
  params: { mimeType: string; data: Buffer | Readable; maxBytes?: number },
  maxBytes: number,
): Promise<{ buffer: Buffer; mimeType: string }> {
  const buffer = Buffer.isBuffer(params.data) ? params.data : await streamToBuffer(params.data, maxBytes);
  assertUploadAllowed(params.mimeType, buffer.byteLength, maxBytes);
  const sniffed = sniffMimeType(buffer);
  if (!sniffed) {
    throw badRequest(
      'Unsupported file content: uploads must be a PDF, JPEG, PNG or WebP file',
    );
  }
  return { buffer, mimeType: sniffed };
}

export class LocalStorageDriver implements StorageDriver {
  readonly name = 'local' as const;

  constructor(private readonly rootDir: string = getConfig().STORAGE_LOCAL_DIR) {}

  private resolveKey(key: string): string {
    const absoluteRoot = path.resolve(this.rootDir);
    const absolute = path.resolve(absoluteRoot, key);
    // Defence against `../` traversal in a key that came from the database or a URL.
    if (!absolute.startsWith(absoluteRoot + path.sep)) {
      throw badRequest('Invalid storage key');
    }
    return absolute;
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
    const absolute = this.resolveKey(key);
    await mkdir(path.dirname(absolute), { recursive: true });
    await writeFile(absolute, buffer);

    return {
      driver: 'local',
      key,
      sizeBytes: buffer.byteLength,
      mimeType,
      checksumSha256: createHash('sha256').update(buffer).digest('hex'),
    };
  }

  async read(key: string): Promise<Buffer> {
    try {
      return await readFile(this.resolveKey(key));
    } catch {
      throw notFound('File not found');
    }
  }

  async stream(key: string): Promise<Readable> {
    const absolute = this.resolveKey(key);
    try {
      await stat(absolute);
    } catch {
      throw notFound('File not found');
    }
    return createReadStream(absolute);
  }

  async delete(key: string): Promise<void> {
    try {
      await unlink(this.resolveKey(key));
    } catch {
      // Deleting a missing file is not an error: the desired end state is reached.
    }
  }

  async exists(key: string): Promise<boolean> {
    try {
      await stat(this.resolveKey(key));
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * S3-compatible driver (MinIO / Cloudflare R2 / AWS S3), ADR-0041. Selected by
 * `STORAGE_DRIVER=s3` plus the S3_* env vars; the local driver stays the
 * default. The import is deferred so the module graph stays circularity-free
 * for the local-only case (s3.ts imports the shared helpers from here).
 */
export function getStorageDriver(): StorageDriver {
  const config = getConfig();
  if (config.STORAGE_DRIVER === 's3') {
    const missing = [
      ['S3_BUCKET', config.S3_BUCKET],
      ['S3_ACCESS_KEY_ID', config.S3_ACCESS_KEY_ID],
      ['S3_SECRET_ACCESS_KEY', config.S3_SECRET_ACCESS_KEY],
    ]
      .filter(([, value]) => !value)
      .map(([name]) => name);
    if (missing.length > 0) {
      throw new Error(
        `STORAGE_DRIVER=s3 requires ${missing.join(', ')} to be set — ` +
          'fix the environment or set STORAGE_DRIVER=local.',
      );
    }
    // Bucket is validated above; the non-null assertions are for the type
    // checker only. Empty endpoint means AWS S3 proper.
    return new S3StorageDriver({
      endpoint: config.S3_ENDPOINT || 'https://s3.amazonaws.com',
      bucket: config.S3_BUCKET!,
      region: config.S3_REGION,
      accessKeyId: config.S3_ACCESS_KEY_ID!,
      secretAccessKey: config.S3_SECRET_ACCESS_KEY!,
    });
  }
  return new LocalStorageDriver(config.STORAGE_LOCAL_DIR);
}

export async function streamToBuffer(stream: Readable, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of stream) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
    total += buffer.byteLength;
    if (total > maxBytes)
      throw badRequest(`File is larger than the ${Math.round(maxBytes / 1024 / 1024)} MB limit`);
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

