/**
 * Workspace host parsing, shared by the middleware (server) and the doors
 * (client). One source of truth so both always agree on what a host means.
 *
 * Host taxonomy on the public root domain (ROOT_DOMAIN, `rentalo.et` in the
 * owner's example, `localhost` in development):
 *
 * - `ROOT_DOMAIN` and `www.ROOT_DOMAIN` — the main site: the marketing page,
 *   signup, and the user-level doors (verify-email, password reset).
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

export type ParsedHost = { kind: 'main' } | { kind: 'workspace'; slug: string };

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
      if (!isReservedOrgSlug(label)) return { kind: 'workspace', slug: label };
    }
  }
  return { kind: 'main' };
}

/** Client-side twin of the middleware's view, for the door pages. */
export function currentHost(hostname: string = typeof window === 'undefined' ? '' : window.location.hostname): ParsedHost {
  return parseWorkspaceHost(hostname, rootDomain());
}

/**
 * A workspace address for display and links: `{slug}.{root}` (no scheme; in
 * development the port is whatever the app is already served on).
 */
export function workspaceHostname(slug: string, root: string = rootDomain()): string {
  return `${slug}.${root}`;
}

/**
 * The root domain as this browser sees it, for display only (the signup
 * suffix, the "your workspace will live at" line). The server decides
 * everything that matters (middleware routing, API scoping, invite links)
 * from the configured ROOT_DOMAIN; baking that into the client bundle would
 * mean a rebuild per domain, so instead the client derives it from the host
 * it is already on: a workspace host minus its label, and the host itself
 * anywhere else (the apex, www, localhost).
 */
export function displayRootDomain(
  hostname: string = typeof window === 'undefined' ? '' : window.location.hostname,
): string {
  const configured = rootDomain();
  const host = hostname.trim().toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  if (!host) return configured;
  if (host === configured || host.endsWith(`.${configured}`)) return configured;
  // high.rentalo.addiskart.com -> rentalo.addiskart.com: one label over a
  // parent that itself has a dot.
  const firstDot = host.indexOf('.');
  if (firstDot > 0) {
    const label = host.slice(0, firstDot);
    const parent = host.slice(firstDot + 1);
    if (parent.includes('.') && /^[a-z0-9]+$/.test(label)) return parent;
  }
  return host;
}
