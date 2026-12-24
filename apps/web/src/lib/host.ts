/**
 * Workspace host parsing, shared by the middleware (server) and the doors
 * (client). One source of truth so both always agree on what a host means.
 *
 * Host taxonomy on the public root domain (ROOT_DOMAIN, `rentalo.et` in the
 * owner's example, `localhost` in development):
 *
 * - `ROOT_DOMAIN` and `www.ROOT_DOMAIN` — the main site: the marketing page,
 *   signup, and the user-level doors (verify-email, password reset).
 * - `admin.ROOT_DOMAIN` — the platform console's own door (owner request,
 *   2026-12-23: "ideally it should be admin.rentalo.addiskart.com"). Its root
 *   IS the console and everything else there redirects to it; see
 *   `platformHostPath`. The label is reserved, so no organization can ever
 *   take it, and it derives from ROOT_DOMAIN alone — moving the deployment to
 *   rentalo.et moves the console to admin.rentalo.et with no code change.
 * - `slug.ROOT_DOMAIN` — an organization's workspace: its own sign-in door,
 *   console, and tenant portal. The slug must be a valid workspace label that
 *   is not one of the platform's reserved labels (`api`, `www`, `mail`, …).
 * - Anything else (IP literals, tunnel preview domains, unknown hosts) is
 *   treated as the main site: a host we cannot map to a workspace can never be
 *   *made* one by a header a client controls.
 */

import { isReservedOrgSlug } from '@pms/shared';

export const DEFAULT_ROOT_DOMAIN = 'localhost';

/** The public root domain this deployment serves; never includes a scheme or port. */
export function rootDomain(env: Record<string, string | undefined> = {}): string {
  const raw = (env.NEXT_PUBLIC_ROOT_DOMAIN ?? env.ROOT_DOMAIN ?? DEFAULT_ROOT_DOMAIN).trim().toLowerCase();
  if (!raw) return DEFAULT_ROOT_DOMAIN;
  // Be forgiving with full origins or trailing dots, but never allow a path.
  return raw.replace(/^[a-z][a-z0-9+.-]*:\/\//, '').replace(/\/+$/, '').replace(/:\d+$/, '');
}

const WORKSPACE_LABEL = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** The reserved label that hosts the platform console: `admin.ROOT_DOMAIN`. */
export const PLATFORM_HOST_LABEL = 'admin';

export type ParsedHost =
  | { kind: 'main' }
  | { kind: 'workspace'; slug: string }
  | { kind: 'platform' };

/**
 * Classify a hostname (no port, already lowercased by the caller).
 * `main` covers the apex, `www`, and every host we cannot recognize.
 */
export function parseWorkspaceHost(hostname: string, root: string = DEFAULT_ROOT_DOMAIN): ParsedHost {
  const host = hostname.trim().toLowerCase().replace(/\.$/, '');
  const apex = root.toLowerCase();
  if (!host || host === apex || host === `www.${apex}`) return { kind: 'main' };
  if (host.endsWith(`.${apex}`)) {
    const label = host.slice(0, -apex.length - 1);
    // A workspace label is a single dot-free slug; anything deeper belongs to
    // the main site, not to an organization.
    if (!label.includes('.') && WORKSPACE_LABEL.test(label) && label.length <= 60) {
      // The one label the platform keeps for itself: the console's door.
      if (label === PLATFORM_HOST_LABEL) return { kind: 'platform' };
      if (!isReservedOrgSlug(label)) return { kind: 'workspace', slug: label };
    }
  }
  return { kind: 'main' };
}

/**
 * The configured root domain as this rendering context sees it, for host
 * classification (the doors, the login slug fallback) and for display (the
 * signup suffix, the "your workspace will live at" line).
 *
 * In the browser that is the page's own `<meta name="root-domain">` — rendered
 * per request by the root layout (`app/layout.tsx`), so the deployment's real
 * root domain reaches the client without being baked into the bundle and
 * moving to another domain stays an env-only change. On the server it is the
 * request's own environment, the same source the middleware reads. When
 * neither carries anything (a bare local-development run) it falls back to
 * the dev default, and callers decide how much the host itself may say.
 */
function declaredRootDomain(): string {
  if (typeof window === 'undefined' || typeof document === 'undefined') return '';
  const meta = document.querySelector('meta[name="root-domain"]')?.getAttribute('content') ?? '';
  return meta.trim() ? rootDomain({ ROOT_DOMAIN: meta }) : '';
}

function envRootDomain(): string {
  return rootDomain(
    typeof process === 'undefined' ? {} : (process.env as Record<string, string | undefined>),
  );
}

/** Client-side twin of the middleware's view, for the door pages. */
export function currentHost(hostname: string = typeof window === 'undefined' ? '' : window.location.hostname): ParsedHost {
  return parseWorkspaceHost(hostname, declaredRootDomain() || envRootDomain());
}

/**
 * A workspace address for display and links: `{slug}.{root}` (no scheme; in
 * development the port is whatever the app is already served on).
 */
export function workspaceHostname(slug: string, root: string = rootDomain()): string {
  return `${slug}.${root}`;
}

/**
 * The platform console's address for display and links: `admin.{root}`. Like
 * every workspace address it derives from the configured ROOT_DOMAIN, so a
 * domain move (rentalo.addiskart.com → rentalo.et) is env-only.
 */
export function platformHostname(root: string = rootDomain()): string {
  return `${PLATFORM_HOST_LABEL}.${root}`;
}

/** What the platform host does with a request path (see middleware.ts). */
export type PlatformHostPath =
  | { action: 'console' }
  | { action: 'pass' }
  | { action: 'redirectToConsole' };

/**
 * Path policy for `admin.ROOT_DOMAIN` — the console's own door, and nothing
 * else. The admin host is deliberately single-minded: an operator who types
 * its address lands on the console (signed out → its login), and no marketing
 * or workspace surface ever renders there.
 *
 * - `/` rewrites to the console itself (`?tab=` survives, so a shared
 *   `admin.rentalo.addiskart.com/?tab=translations` link works);
 * - the console, the credential doors (login, password reset, email
 *   verification), the same-origin API proxy and the PWA offline fallback
 *   pass through untouched;
 * - everything else redirects to the console — marketing, signup, the tenant
 *   portal and every workspace surface live on their own hosts.
 */
const PLATFORM_HOST_EXACT_PATHS = new Set([
  '/login',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/offline',
]);

export function platformHostPath(pathname: string): PlatformHostPath {
  if (pathname === '/') return { action: 'console' };
  if (pathname === '/platform' || pathname.startsWith('/platform/')) return { action: 'pass' };
  if (pathname.startsWith('/api/')) return { action: 'pass' };
  if (PLATFORM_HOST_EXACT_PATHS.has(pathname)) return { action: 'pass' };
  return { action: 'redirectToConsole' };
}

/**
 * The root domain as this browser sees it, for display only (the signup
 * suffix, the "your workspace will live at" line). The server decides
 * everything that matters (middleware routing, API scoping, invite links)
 * from the configured ROOT_DOMAIN; baking that into the client bundle would
 * mean a rebuild per domain, so the client reads the value the root layout
 * published into the page instead.
 *
 * The configured value, when there is one, is the whole answer: every
 * workspace lives there, whatever host served this page. No host heuristic
 * can tell the apex `rentalo.addiskart.com` from a workspace under
 * `addiskart.com`, so the host itself is only consulted in local development,
 * where nothing is configured and `slug.localhost` really is the truth.
 */
export function displayRootDomain(
  hostname: string = typeof window === 'undefined' ? '' : window.location.hostname,
): string {
  const declared = declaredRootDomain();
  if (declared) return declared;
  const configured = envRootDomain();
  if (configured !== DEFAULT_ROOT_DOMAIN) return configured;
  const host = hostname.trim().toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  if (!host) return configured;
  if (host === configured || host.endsWith(`.${configured}`)) return configured;
  // Local-development fallback: one valid workspace label over `localhost`
  // (`acme.localhost` -> `localhost`) or over a dotted parent. WORKSPACE_LABEL
  // accepts hyphenated slugs, so `acme-hyphens.example.com` strips too.
  const firstDot = host.indexOf('.');
  if (firstDot > 0) {
    const label = host.slice(0, firstDot);
    const parent = host.slice(firstDot + 1);
    if (WORKSPACE_LABEL.test(label) && (parent === DEFAULT_ROOT_DOMAIN || parent.includes('.'))) {
      return parent;
    }
  }
  return host;
}
