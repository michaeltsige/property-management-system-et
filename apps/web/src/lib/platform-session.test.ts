// @vitest-environment node
/**
 * Platform-only login routing: an org-less operator (organization null in the
 * login response) lands in the SaaS console, an organization member in the app.
 * The stored session then keeps the display stand-in organization so the shell
 * renders without organization-shaped holes.
 */

import { describe, expect, it } from 'vitest';

import { PLATFORM_DISPLAY_ORG, loginDestination } from './api';

describe('platform-only login routing', () => {
  it('routes an org-less operator to the console', () => {
    expect(loginDestination(true)).toBe('/platform');
  });

  it('routes an organization member to the app', () => {
    expect(loginDestination(false)).toBe('/dashboard');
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
