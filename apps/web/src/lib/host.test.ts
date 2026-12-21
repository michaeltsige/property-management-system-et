/**
 * Workspace host parsing: the contract between the middleware and the doors.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  DEFAULT_ROOT_DOMAIN,
  currentHost,
  displayRootDomain,
  parseWorkspaceHost,
  rootDomain,
  workspaceHostname,
} from './host';

/** Insert or remove the tag the root layout publishes; the display tests pin
 * exactly what the page declares (see app/layout.tsx). */
function setRootDomainMeta(content: string | null) {
  document.querySelector('meta[name="root-domain"]')?.remove();
  if (content !== null) {
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'root-domain');
    meta.setAttribute('content', content);
    document.head.appendChild(meta);
  }
}

describe('parseWorkspaceHost', () => {
  it('treats the apex and www as the main site', () => {
    expect(parseWorkspaceHost('rentalo.et', 'rentalo.et')).toEqual({ kind: 'main' });
    expect(parseWorkspaceHost('www.rentalo.et', 'rentalo.et')).toEqual({ kind: 'main' });
  });

  it('recognizes an organization workspace', () => {
    expect(parseWorkspaceHost('high.rentalo.et', 'rentalo.et')).toEqual({ kind: 'workspace', slug: 'high' });
    expect(parseWorkspaceHost('bole-properties.rentalo.et', 'rentalo.et')).toEqual({
      kind: 'workspace',
      slug: 'bole-properties',
    });
  });

  it('is case-insensitive and dot-tolerant', () => {
    expect(parseWorkspaceHost('HIGH.Rentalo.et.', 'rentalo.et')).toEqual({ kind: 'workspace', slug: 'high' });
  });

  it('never resolves a reserved label to a workspace', () => {
    expect(parseWorkspaceHost('api.rentalo.et', 'rentalo.et')).toEqual({ kind: 'main' });
    expect(parseWorkspaceHost('www.rentalo.et', 'rentalo.et')).toEqual({ kind: 'main' });
    expect(parseWorkspaceHost('status.rentalo.et', 'rentalo.et')).toEqual({ kind: 'main' });
  });

  it('rejects deep and malformed labels: they belong to the main site', () => {
    expect(parseWorkspaceHost('a.b.rentalo.et', 'rentalo.et')).toEqual({ kind: 'main' });
    expect(parseWorkspaceHost('bad_label.rentalo.et', 'rentalo.et')).toEqual({ kind: 'main' });
    expect(parseWorkspaceHost('x-.rentalo.et', 'rentalo.et')).toEqual({ kind: 'main' });
  });

  it('treats unknown hosts as the main site: nothing client-side makes a workspace', () => {
    expect(parseWorkspaceHost('127.0.0.1', 'rentalo.et')).toEqual({ kind: 'main' });
    expect(parseWorkspaceHost('3000-vm.cloudshell.dev', 'rentalo.et')).toEqual({ kind: 'main' });
    expect(parseWorkspaceHost('', 'rentalo.et')).toEqual({ kind: 'main' });
  });

  it('supports development on slug.localhost out of the box', () => {
    expect(parseWorkspaceHost('localhost', DEFAULT_ROOT_DOMAIN)).toEqual({ kind: 'main' });
    expect(parseWorkspaceHost('acme.localhost', DEFAULT_ROOT_DOMAIN)).toEqual({
      kind: 'workspace',
      slug: 'acme',
    });
  });
});

describe('rootDomain', () => {
  it('falls back to localhost when nothing is configured', () => {
    expect(rootDomain({})).toBe(DEFAULT_ROOT_DOMAIN);
  });

  it('accepts a full origin or a bare domain and normalizes case and slashes', () => {
    expect(rootDomain({ NEXT_PUBLIC_ROOT_DOMAIN: 'rentalo.et' })).toBe('rentalo.et');
    expect(rootDomain({ ROOT_DOMAIN: 'https://Rentalo.et/' })).toBe('rentalo.et');
    expect(rootDomain({ NEXT_PUBLIC_ROOT_DOMAIN: 'http://localhost:3000' })).toBe('localhost');
  });

  it('prefers the public variable', () => {
    expect(rootDomain({ NEXT_PUBLIC_ROOT_DOMAIN: 'a.et', ROOT_DOMAIN: 'b.et' })).toBe('a.et');
  });
});

describe('currentHost and workspaceHostname', () => {
  it('classifies the browser location hostname with the configured root', () => {
    // The test environment configures no root domain, so only *.localhost parses
    // as a workspace; anything else stays the main site.
    expect(currentHost('acme.rentalo.et').kind).toBe('main');
    expect(currentHost('acme.localhost')).toEqual({ kind: 'workspace', slug: 'acme' });
    expect(workspaceHostname('acme')).toBe(`acme.${DEFAULT_ROOT_DOMAIN}`);
  });

  it('classifies a real workspace host once the page declares the root domain', () => {
    // The root layout publishes <meta name="root-domain">; with it, the door
    // and the login slug fallback recognize hyphenated workspace hosts.
    setRootDomainMeta('rentalo.addiskart.com');
    expect(currentHost('rentalo-hq.rentalo.addiskart.com')).toEqual({
      kind: 'workspace',
      slug: 'rentalo-hq',
    });
    expect(currentHost('rentalo.addiskart.com').kind).toBe('main');
    expect(currentHost('www.rentalo.addiskart.com').kind).toBe('main');
  });
});

describe('displayRootDomain', () => {
  const ROOT = 'rentalo.addiskart.com';

  afterEach(() => {
    setRootDomainMeta(null);
    delete process.env.ROOT_DOMAIN;
    delete process.env.NEXT_PUBLIC_ROOT_DOMAIN;
    vi.unstubAllGlobals();
  });

  it('shows the configured root on the apex, www, and any workspace host', () => {
    // The browser reads the root layout's <meta name="root-domain"> — the same
    // value on every host, which no host heuristic could reconstruct.
    setRootDomainMeta(ROOT);
    expect(displayRootDomain(ROOT)).toBe(ROOT);
    expect(displayRootDomain(`www.${ROOT}`)).toBe(ROOT);
    expect(displayRootDomain(`rentalo-hq.${ROOT}`)).toBe(ROOT);
    expect(displayRootDomain('bole-properties.rentalo.et')).toBe(ROOT);
  });

  it('normalizes what the page declares before trusting it', () => {
    setRootDomainMeta('https://Rentalo.Addiskart.com:443/');
    expect(displayRootDomain('anything')).toBe(ROOT);
  });

  it('uses the request env when it renders on the server', () => {
    vi.stubGlobal('window', undefined);
    process.env.ROOT_DOMAIN = ROOT;
    expect(displayRootDomain()).toBe(ROOT); // server default: no browser host
    expect(displayRootDomain(`rentalo-hq.${ROOT}`)).toBe(ROOT);
    expect(displayRootDomain(ROOT)).toBe(ROOT);
  });

  it('keeps the local-development fallback on *.localhost when nothing is configured', () => {
    expect(displayRootDomain('localhost')).toBe('localhost');
    expect(displayRootDomain('localhost:3000')).toBe('localhost');
    expect(displayRootDomain('acme.localhost')).toBe('localhost');
    expect(displayRootDomain('acme-hyphens.localhost')).toBe('localhost');
  });

  it('strips a hyphenated workspace label over a dotted parent in the fallback', () => {
    // No meta, no env: the heuristic alone must at least handle a workspace
    // host. WORKSPACE_LABEL accepts hyphens, so the label is recognized.
    expect(displayRootDomain('rentalo-hq.rentalo.addiskart.com')).toBe('rentalo.addiskart.com');
    expect(displayRootDomain('www.rentalo.addiskart.com')).toBe('rentalo.addiskart.com');
  });
});
