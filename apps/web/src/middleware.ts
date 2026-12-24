/**
 * Workspace host routing.
 *
 * Next.js edge middleware: classifies the request's host (see `lib/host.ts`)
 * and routes by kind:
 *
 *  - an organization's workspace host (`slug.ROOT_DOMAIN`):
 *    1. replaces the browser's `x-org-slug` header with the value parsed from
 *       the host — the browser's own copy is deleted first, so only the proxy
 *       ever speaks for the host — and every `/api/*` route handler and server
 *       render below sees exactly this value; the API uses it to scope login
 *       and the tenant portal, and to reject cross-workspace sessions outright;
 *    2. serves the workspace door (`/workspace`) at `/` instead of the
 *       marketing page: an organization's root is its sign-in door, never the
 *       marketing site.
 *
 *  - the platform console's host (`admin.ROOT_DOMAIN`, owner request
 *    2026-12-23: "ideally it should be admin.rentalo.addiskart.com"): its root
 *    rewrites to the console (`/platform`), the credential doors and the
 *    same-origin API proxy pass through, and every other path redirects to the
 *    console (see `platformHostPath`). `x-org-slug` is never set here — the
 *    console is cross-organization by definition.
 *
 * Everything else (the apex, `www`, preview domains, IP literals) passes
 * through untouched: the main site behaves exactly as before, and `/platform`
 * keeps working there too.
 */

import { NextResponse, type NextRequest } from 'next/server';

import { parseWorkspaceHost, platformHostPath, rootDomain } from '@/lib/host';

export function middleware(request: NextRequest) {
  // Behind a proxy (nginx, tunnels) the forwarded host is the one the browser
  // used; locally the Host header is the same thing.
  const rawHost = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? '';
  const hostname = rawHost.split(':')[0].trim().toLowerCase();

  const headers = new Headers(request.headers);
  // Trust boundary: whatever the browser sent is dropped before we decide.
  headers.delete('x-org-slug');

  const parsed = parseWorkspaceHost(hostname, rootDomain(process.env as Record<string, string | undefined>));

  // The console's own door: `/` is the console, foreign paths bounce to it.
  if (parsed.kind === 'platform') {
    const routing = platformHostPath(request.nextUrl.pathname);
    if (routing.action === 'console') {
      // Rewrite, not redirect: the address bar keeps the clean
      // admin.rentalo.addiskart.com, and ?tab= deep links survive.
      const url = request.nextUrl.clone();
      url.pathname = '/platform';
      return NextResponse.rewrite(url, { request: { headers } });
    }
    if (routing.action === 'redirectToConsole') {
      const url = request.nextUrl.clone();
      url.pathname = '/platform';
      url.search = '';
      return NextResponse.redirect(url, 307);
    }
    return NextResponse.next({ request: { headers } });
  }

  if (parsed.kind !== 'workspace') return NextResponse.next({ request: { headers } });

  headers.set('x-org-slug', parsed.slug);

  if (request.nextUrl.pathname === '/') {
    const url = request.nextUrl.clone();
    url.pathname = '/workspace';
    return NextResponse.rewrite(url, { request: { headers } });
  }
  return NextResponse.next({ request: { headers } });
}

// Everything but framework statics and public assets: the proxy routes and
// every page must see the host classification.
export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|icon\\.png|manifest\\.webmanifest|workbox-|sw\\.js|images/|icons/|screenshots/).*)',
  ],
};
