// @vitest-environment node
/**
 * Platform-only login routing: where a login lands depends on where it
 * happened. An org-less operator (organization null in the login response)
 * always lands in the SaaS console; an organization member in the app —
 * except on the console's own host (admin.ROOT_DOMAIN), where a platform
 * admin signing in stays in the console even with a membership (owner
 * request, 2026-12-23). The stored session then keeps the display stand-in
 * organization so the shell renders without organization-shaped holes.
 */

import { describe, expect, it } from 'vitest';

import { PLATFORM_DISPLAY_ORG, loginRoute } from './api';

describe('login routing', () => {
  it('routes an org-less operator to the console from any host', () => {
    expect(loginRoute('main', { platformOnly: true, isPlatformAdmin: true, hasWorkspaceUrl: false })).toBe('platform');
    expect(loginRoute('platform', { platformOnly: true, isPlatformAdmin: true, hasWorkspaceUrl: false })).toBe('platform');
    expect(loginRoute('workspace', { platformOnly: true, isPlatformAdmin: true, hasWorkspaceUrl: false })).toBe('platform');
  });

  it('keeps a platform admin in the console when they sign in on the admin host', () => {
    // The owner's own accounts are platform admins WITH a membership (option
    // C): on rentalo.addiskart.com they are handed to their workspace, but on
    // admin.rentalo.addiskart.com the console is the door they walked through.
    expect(
      loginRoute('platform', { platformOnly: false, isPlatformAdmin: true, hasWorkspaceUrl: true }),
    ).toBe('platform');
  });

  it('hands an organization member off to their workspace from the main site', () => {
    expect(loginRoute('main', { platformOnly: false, isPlatformAdmin: false, hasWorkspaceUrl: true })).toBe('handoff');
  });

  it('sends a stray non-admin from the admin host to their workspace, not the console', () => {
    expect(loginRoute('platform', { platformOnly: false, isPlatformAdmin: false, hasWorkspaceUrl: true })).toBe(
      'handoff',
    );
  });

  it('goes straight to the app on a workspace host', () => {
    expect(loginRoute('workspace', { platformOnly: false, isPlatformAdmin: false, hasWorkspaceUrl: true })).toBe(
      'dashboard',
    );
  });

  it('falls back to the dashboard when no workspace address is known', () => {
    expect(loginRoute('main', { platformOnly: false, isPlatformAdmin: false, hasWorkspaceUrl: false })).toBe(
      'dashboard',
    );
    expect(loginRoute('platform', { platformOnly: false, isPlatformAdmin: false, hasWorkspaceUrl: false })).toBe(
      'dashboard',
    );
  });

  it('provides a shell-shaped display stand-in organization', () => {
    expect(PLATFORM_DISPLAY_ORG).toMatchObject({
      name: 'Rentalo Platform',
      slug: 'platform',
      currency: 'ETB',
      calendar: 'ethiopian',
      language: 'en',
    });
  });
});
