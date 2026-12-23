import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { getPrisma } from '../lib/prisma.js';
import { issueTokens } from '../services/auth.service.js';
import { authHeader, createOrganizationFixture, type Fixture } from './helpers.js';

const app = createApp();

/** A fixture whose owner is additionally a platform operator. */
async function platformFixture(label = 'platform-translations'): Promise<Fixture> {
  const fixture = await createOrganizationFixture(label);
  const prisma = getPrisma();
  await prisma.user.update({ where: { id: fixture.userId }, data: { isPlatformAdmin: true } });
  const tokens = await issueTokens(fixture.userId, fixture.organizationId, 'owner_admin', fixture.email, true);
  return { ...fixture, accessToken: tokens.accessToken };
}

// Real catalog keys, so the manager rows actually surface the overrides.
const KEY = 'unit.detail';
const IMPORT_KEY = 'dashboard.vacant_units';
const USED_KEYS = [KEY, IMPORT_KEY];

// Overrides are global and the test database persists between files: clean
// every row (and its revisions) this file created, whoever wrote it.
afterAll(async () => {
  const prisma = getPrisma();
  const rows = await prisma.translationOverride.findMany({ where: { key: { in: USED_KEYS } } });
  if (rows.length > 0) {
    await prisma.translationRevision.deleteMany({ where: { overrideId: { in: rows.map((row) => row.id) } } });
    await prisma.translationOverride.deleteMany({ where: { id: { in: rows.map((row) => row.id) } } });
  }
});

describe('platform translation management', () => {
  it('refuses non-platform staff with 403 and anonymous callers with 401', async () => {
    const owner = await createOrganizationFixture('platform-translations-denied');

    await request(app).get('/api/v1/platform/translations').set(authHeader(owner)).expect(403);
    await request(app)
      .put(`/api/v1/platform/translations/${KEY}`)
      .set(authHeader(owner))
      .send({ language: 'am', text: 'x', status: 'reviewed' })
      .expect(403);
    await request(app).get('/api/v1/platform/translations').expect(401);
  });

  it('creates, updates and reverts a global override with history, and the feed applies it to EVERY organization', async () => {
    const platform = await platformFixture('platform-translations-crud');
    const headers = authHeader(platform);

    // Create: the platform console writes a global override (organizationId IS NULL).
    const created = await request(app)
      .put(`/api/v1/platform/translations/${KEY}`)
      .set(headers)
      .send({ language: 'am', text: 'የክፍል ዝርዝር (የተሻሻለ)', status: 'reviewed' })
      .expect(200);
    expect(created.body.override.organizationId).toBeNull();

    const prisma = getPrisma();
    let [row] = await prisma.translationOverride.findMany({ where: { key: KEY, language: 'am' } });
    expect(row.organizationId).toBeNull();
    expect(row.status).toBe('reviewed');
    expect(await prisma.translationRevision.count({ where: { overrideId: row.id, changeType: 'create' } })).toBe(1);

    // The manager list shows the override with its source.
    const list = await request(app).get('/api/v1/platform/translations?language=am').set(headers).expect(200);
    const listed = list.body.rows.find((r: { key: string }) => r.key === KEY);
    expect(listed).toBeDefined();
    expect(listed.current).toBe('የክፍል ዝርዝር (የተሻሻለ)');
    expect(listed.source).toBe('global_override');
    expect(listed.hasOverride).toBe(true);
    expect(list.body.coverage).toHaveProperty('am');

    // The STAFF FEED (a different organization's owner, no platform flag)
    // resolves the same override: translations are one set for the project.
    const otherOwner = await createOrganizationFixture('platform-translations-feed');
    const feed = await request(app)
      .get('/api/v1/translations?language=am')
      .set(authHeader(otherOwner))
      .expect(200);
    const fed = feed.body.rows.find((r: { key: string }) => r.key === KEY);
    expect(fed.current).toBe('የክፍል ዝርዝር (የተሻሻለ)');
    expect(fed.source).toBe('global_override');

    // Update: a second PUT rewrites the text and appends an update revision.
    await request(app)
      .put(`/api/v1/platform/translations/${KEY}`)
      .set(headers)
      .send({ language: 'am', text: 'የክፍል ዝርዝር (ሁለተኛ ማሻሻያ)', status: 'reviewed' })
      .expect(200);
    [row] = await prisma.translationOverride.findMany({ where: { key: KEY, language: 'am' } });
    expect(row.text).toBe('የክፍል ዝርዝር (ሁለተኛ ማሻሻያ)');
    expect(await prisma.translationRevision.count({ where: { overrideId: row.id } })).toBe(2);

    // History answers with the revision trail.
    const history = await request(app)
      .get(`/api/v1/platform/translations/${KEY}/history?language=am`)
      .set(headers)
      .expect(200);
    expect(history.body.revisions).toHaveLength(2);
    expect(history.body.revisions[0].changeType).toBe('update');
    expect(history.body.revisions[1].changeType).toBe('create');

    // Revert: the override disappears, a revert revision keeps the record,
    // and the feed falls back to the shipped catalog.
    await request(app).delete(`/api/v1/platform/translations/${KEY}?language=am`).set(headers).expect(204);
    expect(await prisma.translationOverride.count({ where: { key: KEY, language: 'am' } })).toBe(0);
    expect(await prisma.translationRevision.count({ where: { changeType: 'revert' } })).toBeGreaterThan(0);

    const feedAfter = await request(app)
      .get('/api/v1/translations?language=am')
      .set(authHeader(otherOwner))
      .expect(200);
    const fedAfter = feedAfter.body.rows.find((r: { key: string }) => r.key === KEY);
    expect(fedAfter.source).not.toBe('global_override');
    expect(fedAfter.hasOverride).toBe(false);

    // Reverting again is a 404, not a silent no-op.
    await request(app).delete(`/api/v1/platform/translations/${KEY}?language=am`).set(headers).expect(404);
  });

  it('exports the current global rows and imports a CSV back into the global scope', async () => {
    const platform = await platformFixture('platform-translations-csv');
    const headers = authHeader(platform);

    const csv = [
      'key,language,status,text,organization_id',
      `${IMPORT_KEY},om,reviewed,"Iddoo duwwaa (kan foojjaname)",`,
    ].join('\n');

    // Dry run counts, writes nothing.
    const dry = await request(app)
      .post('/api/v1/platform/translations/import')
      .set(headers)
      .send({ csv, status: 'unreviewed', dryRun: true })
      .expect(200);
    expect(dry.body).toEqual({ dryRun: true, wouldImport: 1 });

    // Real import writes a GLOBAL row with history.
    const done = await request(app)
      .post('/api/v1/platform/translations/import')
      .set(headers)
      .send({ csv, status: 'reviewed', dryRun: false })
      .expect(200);
    expect(done.body.imported).toBe(1);

    const prisma = getPrisma();
    const [row] = await prisma.translationOverride.findMany({ where: { key: IMPORT_KEY, language: 'om' } });
    expect(row.organizationId).toBeNull();
    expect(row.text).toBe('Iddoo duwwaa (kan foojjaname)');

    // Export round-trips the override.
    const exported = await request(app)
      .get('/api/v1/platform/translations/export?language=om')
      .set(headers)
      .expect(200);
    expect(exported.text).toContain(IMPORT_KEY);
    expect(exported.text).toContain('Iddoo duwwaa (kan foojjaname)');

    // A bad header is rejected with a plain 400.
    await request(app)
      .post('/api/v1/platform/translations/import')
      .set(headers)
      .send({ csv: 'wrong,header\na,b', dryRun: false })
      .expect(400);
  });
});

describe('organization-scoped translation management is gone', () => {
  it('answers 404 for the removed write routes, while the read feed and lint stay', async () => {
    const owner = await createOrganizationFixture('platform-translations-legacy');
    const headers = authHeader(owner);

    await request(app)
      .put(`/api/v1/translations/${KEY}`)
      .set(headers)
      .send({ language: 'am', text: 'x', status: 'reviewed' })
      .expect(404);
    await request(app)
      .delete(`/api/v1/translations/${KEY}?language=am`)
      .set(headers)
      .expect(404);
    await request(app)
      .post('/api/v1/translations/import')
      .set(headers)
      .send({ csv: 'key,language,status,text,organization_id' })
      .expect(404);
    await request(app).get('/api/v1/translations/export?language=am').set(headers).expect(404);
    await request(app).get(`/api/v1/translations/${KEY}/history?language=am`).set(headers).expect(404);

    // The runtime feed and the lint report survive — every staff screen and
    // CI still depend on them.
    await request(app).get('/api/v1/translations?language=am').set(headers).expect(200);
    await request(app).get('/api/v1/translations/lint').set(headers).expect(200);
  });
});
