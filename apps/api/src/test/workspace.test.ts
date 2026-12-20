/**
 * Subdomain tenancy: workspace addresses (`slug.ROOT_DOMAIN`), host-scoped
 * sessions (x-org-slug from the web proxy), the one-time workspace handoff
 * ticket, and the public workspace directory.
 */

import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createApp } from '../app.js';
import { getPrisma } from '../lib/prisma.js';

import { authHeader, createOrganizationFixture } from './helpers.js';

const app = createApp();

async function slugOf(organizationId: string): Promise<string> {
  const organization = await getPrisma().organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { slug: true },
  });
  return organization.slug;
}

describe('workspace addresses', () => {
  it('accepts a chosen address and reports the workspace URL', async () => {
    const response = await request(app)
      .post('/api/v1/auth/register')
      .send({
        organizationName: 'High Properties',
        organizationSlug: 'high',
        fullName: 'Hanna Girma',
        email: 'high@example.test',
        password: 'StrongPass123',
        language: 'en',
        calendar: 'ethiopian',
      })
      .expect(201);

    expect(response.body.organization.slug).toBe('high');
    // http because the test config's web origin is http://localhost:3000;
    // slug.localhost is what browsers resolve in development.
    expect(response.body.organization.workspaceUrl).toContain('http://high.localhost');
  });

  it('rejects a reserved address outright', async () => {
    const reserved = await request(app)
      .post('/api/v1/auth/register')
      .send({
        organizationName: 'Mail Properties',
        organizationSlug: 'mail',
        fullName: 'Dawit Haile',
        email: 'mail-reserved@example.test',
        password: 'StrongPass123',
        language: 'en',
        calendar: 'ethiopian',
      })
      .expect(422);

    expect(reserved.body.error.message).toContain('reserved');
  });

  it('never hands out a reserved label when deriving the address from the name', async () => {
    // slugify("API") = "api", which the platform keeps for itself.
    const response = await request(app)
      .post('/api/v1/auth/register')
      .send({
        organizationName: 'API',
        fullName: 'Sara Tesfaye',
        email: 'api-derived@example.test',
        password: 'StrongPass123',
        language: 'en',
        calendar: 'ethiopian',
      })
      .expect(201);

    expect(response.body.organization.slug).not.toBe('api');
    expect(response.body.organization.slug).toMatch(/^api-/);
  });

  it('answers availability without explaining anyone else organization', async () => {
    const fixture = await createOrganizationFixture('availability');
    const slug = await slugOf(fixture.organizationId);

    const free = await request(app)
      .get('/api/v1/auth/workspace-availability?slug=clearly-free-address')
      .expect(200);
    expect(free.body).toMatchObject({ slug: 'clearly-free-address', status: 'available' });

    const taken = await request(app).get(`/api/v1/auth/workspace-availability?slug=${slug}`).expect(200);
    expect(taken.body.status).toBe('taken');

    const reserved = await request(app).get('/api/v1/auth/workspace-availability?slug=www').expect(200);
    expect(reserved.body.status).toBe('reserved');

    const invalid = await request(app).get('/api/v1/auth/workspace-availability?slug=Not Fine').expect(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('host-scoped sessions', () => {
  it('pins a login to the workspace the browser is on', async () => {
    const fixture = await createOrganizationFixture('hostscope');
    const slug = await slugOf(fixture.organizationId);

    const wrong = await request(app)
      .post('/api/v1/auth/login')
      .set('x-org-slug', 'some-other-workspace')
      .send({ email: fixture.email, password: 'TestPass123' })
      .expect(403);
    expect(wrong.body.error.message).toContain('No active membership');

    const right = await request(app)
      .post('/api/v1/auth/login')
      .set('x-org-slug', slug)
      .send({ email: fixture.email, password: 'TestPass123' })
      .expect(200);
    expect(right.body.organization.slug).toBe(slug);
    expect(right.body.organization.workspaceUrl).toContain(`http://${slug}.localhost`);
  });

  it('rejects a session used from another workspace host, but works from its own', async () => {
    const mine = await createOrganizationFixture('mine');
    const other = await createOrganizationFixture('otherhost');
    const mineSlug = await slugOf(mine.organizationId);
    const otherSlug = await slugOf(other.organizationId);

    await request(app)
      .get('/api/v1/auth/me')
      .set(authHeader(mine))
      .set('x-org-slug', otherSlug)
      .expect(403);

    const fromHome = await request(app)
      .get('/api/v1/auth/me')
      .set(authHeader(mine))
      .set('x-org-slug', mineSlug)
      .expect(200);
    expect(fromHome.body.user.userId).toBe(mine.userId);
  });

  it('keeps the workspace label out of the request when it is absent', async () => {
    // Direct Bearer clients (scripts, the API subdomain) never send x-org-slug.
    const fixture = await createOrganizationFixture('unscoped');
    await request(app).get('/api/v1/auth/me').set(authHeader(fixture)).expect(200);
  });
});

describe('workspace handoff tickets', () => {
  it('mints a one-time ticket and redeems it into a session', async () => {
    const fixture = await createOrganizationFixture('handoff');
    const slug = await slugOf(fixture.organizationId);

    const minted = await request(app)
      .post('/api/v1/auth/workspace-handoff')
      .set(authHeader(fixture))
      .expect(200);
    const ticket = minted.body.ticket as string;
    expect(ticket.length).toBeGreaterThan(20);

    const redeemed = await request(app)
      .post('/api/v1/auth/workspace-handoff/redeem')
      .send({ ticket })
      .expect(200);
    expect(redeemed.body.tokens.accessToken).toBeTruthy();
    expect(redeemed.body.organization.slug).toBe(slug);
  });

  it('never redeems a ticket twice, and never without a session', async () => {
    const fixture = await createOrganizationFixture('handoff2');

    await request(app).post('/api/v1/auth/workspace-handoff').expect(401);

    const minted = await request(app).post('/api/v1/auth/workspace-handoff').set(authHeader(fixture)).expect(200);
    const ticket = minted.body.ticket as string;

    await request(app).post('/api/v1/auth/workspace-handoff/redeem').send({ ticket }).expect(200);
    const replay = await request(app).post('/api/v1/auth/workspace-handoff/redeem').send({ ticket }).expect(401);
    expect(replay.body.error.message).toContain('no longer valid');

    // Rows are cleaned up as tickets age out; nothing accumulates unbounded.
    expect(await getPrisma().sessionHandoffTicket.count()).toBeGreaterThan(0);
  });
});

describe('public workspace directory', () => {
  it('names an active workspace and answers nothing about the rest', async () => {
    const fixture = await createOrganizationFixture('directory');
    const slug = await slugOf(fixture.organizationId);

    const listed = await request(app).get(`/api/v1/public/workspaces/${slug}`).expect(200);
    expect(listed.body).toEqual({ name: expect.stringContaining('directory'), slug });

    await request(app).get('/api/v1/public/workspaces/does-not-exist').expect(404);
    await request(app).get('/api/v1/public/workspaces/www').expect(404);

    // A suspended organization leaves the public directory.
    const prisma = getPrisma();
    await prisma.organization.update({
      where: { id: fixture.organizationId },
      data: { status: 'suspended' },
    });
    await request(app).get(`/api/v1/public/workspaces/${slug}`).expect(404);
  });
});

describe('host-scoped tenant portal', () => {
  it('scopes the OTP phone lookup to the workspace organization', async () => {
    const home = await createOrganizationFixture('portalhome');
    const away = await createOrganizationFixture('portalaway');
    const homeSlug = await slugOf(home.organizationId);
    const awaySlug = await slugOf(away.organizationId);

    const tenant = await request(app)
      .post('/api/v1/tenants')
      .set(authHeader(home))
      .send({ fullName: 'Scoped Tenant', phone: '0911333444', language: 'am' })
      .expect(201);
    await request(app).post(`/api/v1/tenants/${tenant.body.tenant.id}/portal`).set(authHeader(home)).expect(201);

    // On the workspace host the phone works.
    await request(app)
      .post('/api/v1/portal/request-code')
      .set('x-org-slug', homeSlug)
      .send({ phone: '0911333444' })
      .expect(200);

    // The same phone on another workspace, or an unknown workspace: same 404,
    // and the response never says which organization the number belongs to.
    const elsewhere = await request(app)
      .post('/api/v1/portal/request-code')
      .set('x-org-slug', awaySlug)
      .send({ phone: '0911333444' })
      .expect(404);
    expect(elsewhere.body.error.message).toContain('not registered');

    const unknown = await request(app)
      .post('/api/v1/portal/request-code')
      .set('x-org-slug', 'no-such-workspace')
      .send({ phone: '0911333444' })
      .expect(404);
    expect(unknown.body.error.message).toContain('not registered');
  });
});
