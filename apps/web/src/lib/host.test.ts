/**
 * Workspace host parsing: the contract between the middleware and the doors.
 */

import { describe, expect, it } from 'vitest';

import {
  DEFAULT_ROOT_DOMAIN,
  currentHost,
  parseWorkspaceHost,
  rootDomain,
  workspaceHostname,
} from './host';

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
});
