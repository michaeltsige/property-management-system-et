/**
 * Request context: request id, logger, authenticated principal, and the
 * organization scope used by every query.
 */

import type { NextFunction, Request, Response } from 'express';

import type { AuthPrincipal } from '@pms/shared';

import { newRequestId } from '../lib/crypto.js';
import { logger } from '../lib/logger.js';
import { forbidden, unauthenticated } from '../lib/errors.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      requestId: string;
      auth?: AuthPrincipal;
      /** Token id of the access token, useful for audit correlation. */
      tokenId?: string;
      /**
       * Workspace label when the request came in through a host-scoped web
       * proxy (`slug.ROOT_DOMAIN`). Undefined on the apex, the API subdomain
       * and every direct Bearer client. Set by {@link workspaceContext}.
       */
      orgSlug?: string;
    }
  }
}

export function requestContext(req: Request, res: Response, next: NextFunction): void {
  req.requestId = (req.header('x-request-id') ?? '').trim() || newRequestId();
  res.setHeader('x-request-id', req.requestId);
  next();
}

const ORG_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Workspace host scoping.
 *
 * The web app's proxy serves each organization at `slug.ROOT_DOMAIN` and sends
 * `x-org-slug` with every forwarded request. The browser's own copy of that
 * header is dropped by the proxy's forward allowlist, and direct API clients
 * (the API subdomain, scripts, the future mobile app) never send it — so its
 * presence means "this request claims to come from that workspace host".
 *
 * The value only ever *narrows* what a session may do: {@link requireAuth}
 * rejects a token that was not issued for this exact workspace, and the portal
 * and login flows use it to scope lookups. It can never widen access, so a
 * forged copy from a non-browser client fails closed rather than open.
 */
export function workspaceContext(req: Request, _res: Response, next: NextFunction): void {
  const raw = (req.header('x-org-slug') ?? '').trim().toLowerCase();
  if (raw && raw.length <= 60 && ORG_SLUG_PATTERN.test(raw)) req.orgSlug = raw;
  next();
}

/** Requires an authenticated principal; used on every route except health/auth. */
export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    next(unauthenticated());
    return;
  }
  // A host-scoped request must carry a session minted for that same workspace:
  // the cookie jar on `acme.ROOT_DOMAIN` must never open `other.ROOT_DOMAIN`.
  // Platform-only sessions (no membership) have no workspace and no business
  // on an organization host either.
  if (req.orgSlug && req.auth.organizationSlug !== req.orgSlug) {
    next(
      forbidden(
        req.auth.organizationSlug === null
          ? 'This page is a workspace. Platform operators sign in on the main site.'
          : 'This session belongs to a different workspace. Sign in at your own workspace address.',
      ),
    );
    return;
  }
  next();
}

/**
 * The organization a request operates on.
 *
 * Platform admins may target another organization explicitly with the
 * `x-organization-id` header (used by support tooling); everyone else is pinned
 * to the organization in their access token. A platform-only operator (no
 * membership, `org: null`) has no implicit scope: without the header the
 * request is rejected — the console surface is reached through platform routes,
 * not org-scoped ones.
 */
export function organizationIdOf(req: Request): string {
  const principal = req.auth;
  if (!principal) throw unauthenticated();
  if (principal.isPlatformAdmin) {
    const override = req.header('x-organization-id');
    if (override && override.trim().length > 0) return override.trim();
  }
  if (principal.organizationId === null) {
    throw unauthenticated('This session is not scoped to an organization');
  }
  return principal.organizationId;
}

export function logRequestCompletion(req: Request, res: Response, startedAt: number): void {
  logger.info(
    {
      requestId: req.requestId,
      method: req.method,
      url: req.originalUrl,
      status: res.statusCode,
      durationMs: Date.now() - startedAt,
      userId: req.auth?.userId,
      organizationId: req.auth?.organizationId,
    },
    'request completed',
  );
}
