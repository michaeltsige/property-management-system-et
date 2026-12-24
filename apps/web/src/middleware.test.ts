// @vitest-environment node
/**
 * The middleware's host routing, exercised the way nginx sends it: one request
 * per host kind, asserting exactly what changes — the rewrite target on the
 * admin host's root, the 307 for foreign paths there, the `x-org-slug` the API
 * trusts on workspace hosts — and what must never change (the apex and every
 * unrecognized host; a browser-forged `x-org-slug` is always dropped).
 */

import { afterEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';

import { middleware } from './middleware';

// The production deployment's root: admin.rentalo.addiskart.com is the
// console's door, rentalo-hq.rentalo.addiskart.com a workspace.
const ROOT = 'rentalo.addiskart.com';

function request(path: string, host: string, extra: Record<string, string> = {}) {
  return new NextRequest(`https://${host}${path}`, { headers: { host, ...extra } });
}

/** The request headers the middleware actually forwarded, as the app sees them. */
function forwardedSlug(response: Response): string | null {
  return response.headers.get('x-middleware-request-x-org-slug');
}

describe('middleware host routing', () => {
  afterEach(() => {
    delete process.env.ROOT_DOMAIN;
    delete process.env.NEXT_PUBLIC_ROOT_DOMAIN;
  });

  it("rewrites the admin host's root to the platform console, with no org scope", () => {
    process.env.ROOT_DOMAIN = ROOT;
    const response = middleware(request('/', `admin.${ROOT}`));
    expect(response.headers.get('x-middleware-rewrite')).toContain('/platform');
    expect(forwardedSlug(response)).toBeNull();
  });

  it("keeps the admin host's ?tab= deep link alive through the root rewrite", () => {
    process.env.ROOT_DOMAIN = ROOT;
    const response = middleware(request('/?tab=translations', `admin.${ROOT}`));
    expect(response.headers.get('x-middleware-rewrite')).toContain('/platform?tab=translations');
  });

  it('redirects foreign paths on the admin host back to the console, dropping the query', () => {
    process.env.ROOT_DOMAIN = ROOT;
    for (const path of ['/dashboard', '/pricing?x=1', '/register', '/portal/login']) {
      const response = middleware(request(path, `admin.${ROOT}`));
      expect(response.status).toBe(307);
      const location = response.headers.get('location') ?? '';
      expect(location.endsWith('/platform')).toBe(true);
      expect(location).not.toContain('?');
    }
  });

  it('lets the console, its credential doors and the API proxy through on the admin host', () => {
    process.env.ROOT_DOMAIN = ROOT;
    for (const path of ['/platform', '/platform?tab=subscriptions', '/login', '/api/v1/platform/organizations']) {
      const response = middleware(request(path, `admin.${ROOT}`));
      expect(response.status).toBe(200);
      expect(response.headers.get('x-middleware-rewrite')).toBeNull();
      expect(forwardedSlug(response)).toBeNull();
    }
  });

  it('serves the workspace door at a workspace root and pins the org slug from the host', () => {
    process.env.ROOT_DOMAIN = ROOT;
    const response = middleware(request('/', `rentalo-hq.${ROOT}`));
    expect(response.headers.get('x-middleware-rewrite')).toContain('/workspace');
    expect(forwardedSlug(response)).toBe('rentalo-hq');
  });

  it('pins the org slug on every workspace path, not just the root', () => {
    process.env.ROOT_DOMAIN = ROOT;
    const response = middleware(request('/tenants', `rentalo-hq.${ROOT}`));
    expect(response.status).toBe(200);
    expect(forwardedSlug(response)).toBe('rentalo-hq');
  });

  it('replaces a browser-forged x-org-slug with the host truth on workspaces', () => {
    process.env.ROOT_DOMAIN = ROOT;
    const response = middleware(request('/dashboard', `rentalo-hq.${ROOT}`, { 'x-org-slug': 'evil-org' }));
    expect(forwardedSlug(response)).toBe('rentalo-hq');
  });

  it('drops a browser-forged x-org-slug on the apex and the admin host alike', () => {
    process.env.ROOT_DOMAIN = ROOT;
    for (const host of [ROOT, `admin.${ROOT}`]) {
      const response = middleware(request('/', host, { 'x-org-slug': 'evil-org' }));
      expect(forwardedSlug(response)).toBeNull();
    }
  });

  it('leaves the apex and unrecognized hosts completely untouched', () => {
    process.env.ROOT_DOMAIN = ROOT;
    for (const host of [ROOT, `www.${ROOT}`, '127.0.0.1', 'preview.some-tunnel.dev']) {
      const response = middleware(request('/', host));
      expect(response.status).toBe(200);
      expect(response.headers.get('x-middleware-rewrite')).toBeNull();
      expect(forwardedSlug(response)).toBeNull();
    }
  });

  it('recognizes the admin host in local development too (admin.localhost)', () => {
    // No ROOT_DOMAIN configured: the dev default is localhost, and modern
    // browsers resolve admin.localhost to 127.0.0.1.
    const response = middleware(request('/', 'admin.localhost:3000', { 'x-forwarded-host': 'admin.localhost:3000' }));
    expect(response.headers.get('x-middleware-rewrite')).toContain('/platform');
  });
});
