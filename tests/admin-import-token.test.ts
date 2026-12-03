import { describe, it, expect, beforeEach, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import app from '../src/server/index';
import { createTestDb } from './test-db-helper';
import * as schema from '../src/server/db/schema';
import type { Env } from '../src/server/env';

const VALID_TOKEN = 'test-admin-import-secret-token-9f8e7d6c5b4a';

describe('Admin Import API-Key Auth (ADMIN_IMPORT_TOKEN)', () => {
  let env: Env;
  let db: ReturnType<typeof createTestDb>['db'];

  beforeEach(() => {
    const setup = createTestDb();
    db = setup.db;
    env = {
      DB: setup.d1,
      ENVIRONMENT: 'development',
      APP_URL: 'http://localhost:5173',
      EMAIL_PROVIDER: 'console',
      ADMIN_IMPORT_TOKEN: VALID_TOKEN,
    };
  });

  async function registerUser(name: string, email: string, password = 'Password123') {
    const res = await app.request(
      '/api/auth/signup',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          email,
          password,
          headline: 'Operator',
          companyName: 'Test Org',
          position: 'Lead',
          location: 'Vancouver, BC',
          industry: 'Technology',
        }),
      },
      env
    );
    expect(res.status).toBe(201);
    const setCookie = res.headers.get('set-cookie') || '';
    const sessionMatch = setCookie.match(/keylenta_session=[^;]+/);
    const data = (await res.json()) as any;
    return {
      user: data.user as { id: string; email: string; name: string },
      cookie: sessionMatch ? sessionMatch[0] : '',
      csrfToken: data.user.csrfToken as string,
    };
  }

  async function promoteToAdmin(userId: string) {
    await env.DB.prepare("UPDATE users SET system_role = 'admin' WHERE id = ?")
      .bind(userId)
      .run();
  }

  it('allows POST /api/admin/companies/import with a valid Bearer token, logs actor="api-import", and returns the summary', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const payload = [
        {
          slug: 'aurora-grid',
          name: 'Aurora Grid Systems',
          website: 'https://auroragrid.ca',
          headquarters: 'Calgary, AB',
          industry: 'Clean Energy',
          description: 'Grid-scale battery telemetry.',
          update: {
            body: 'Aurora Grid Systems commissioned a 40 MWh storage pilot in Alberta.',
            external_url: 'https://auroragrid.ca/news/pilot',
            category: 'product-launch',
          },
        },
      ];

      const res = await app.request(
        '/api/admin/companies/import',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${VALID_TOKEN}`,
          },
          body: JSON.stringify(payload),
        },
        env
      );

      expect(res.status).toBe(200);
      const summary = (await res.json()) as any;
      expect(summary).toMatchObject({
        dryRun: false,
        companiesCreated: 1,
        companiesMatched: 0,
        updatesCreated: 1,
        updatesSkipped: 0,
        errors: [],
      });

      const anns = await db.select().from(schema.announcements);
      expect(anns).toHaveLength(1);
      expect(anns[0].authorUserId).toBe('api-import');

      const audits = await db.select().from(schema.auditLogs);
      expect(audits).toHaveLength(1);
      expect(audits[0].actorUserId).toBe('api-import');
      expect(audits[0].action).toBe('admin_companies_import');

      const loggedImport = logSpy.mock.calls
        .map((args) => args[0])
        .find((msg) => typeof msg === 'string' && msg.includes('"admin_companies_import"'));
      expect(loggedImport).toBeDefined();
      expect(JSON.parse(loggedImport as string).actor).toBe('api-import');

      // Published announcement authored by api-import appears in the public feed
      const feedRes = await app.request('/api/announcements', { method: 'GET' }, env);
      expect(feedRes.status).toBe(200);
      const feed = (await feedRes.json()) as any;
      expect(feed.announcements).toHaveLength(1);
      expect(feed.announcements[0].companySlug).toBe('aurora-grid');

      // Second identical import reports matched company and skipped duplicate update
      const secondRes = await app.request(
        '/api/admin/companies/import',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${VALID_TOKEN}`,
          },
          body: JSON.stringify(payload),
        },
        env
      );
      expect(secondRes.status).toBe(200);
      const secondSummary = (await secondRes.json()) as any;
      expect(secondSummary.companiesCreated).toBe(0);
      expect(secondSummary.companiesMatched).toBe(1);
      expect(secondSummary.updatesCreated).toBe(0);
      expect(secondSummary.updatesSkipped).toBe(1);
    } finally {
      logSpy.mockRestore();
    }
  });

  it('supports dry_run on POST /api/admin/companies/import with a valid Bearer token without writing to DB', async () => {
    const res = await app.request(
      '/api/admin/companies/import?dry_run=true',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${VALID_TOKEN}`,
        },
        body: JSON.stringify([
          {
            slug: 'preview-co',
            name: 'Preview Co',
            website: 'https://previewco.ca',
            update: {
              body: 'Preview-only update body.',
              external_url: 'https://previewco.ca/news',
            },
          },
        ]),
      },
      env
    );

    expect(res.status).toBe(200);
    const summary = (await res.json()) as any;
    expect(summary.dryRun).toBe(true);
    expect(summary.companiesCreated).toBe(1);
    expect(summary.updatesCreated).toBe(1);

    expect(await db.select().from(schema.companies)).toHaveLength(0);
    expect(await db.select().from(schema.announcements)).toHaveLength(0);
    expect(await db.select().from(schema.auditLogs)).toHaveLength(0);
    expect(await db.select().from(schema.users)).toHaveLength(0);
  });

  it('allows POST /api/admin/company-follows/import with a valid Bearer token (dry_run and real run)', async () => {
    const now = Date.now();
    await db.insert(schema.companies).values([
      {
        id: 'cmp_source',
        slug: 'northstar-robotics',
        name: 'Northstar Robotics',
        website: 'https://northstarrobotics.ca',
        isClaimed: 0,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cmp_target',
        slug: 'pacific-ventures',
        name: 'Pacific Ventures',
        website: 'https://pacificventures.ca',
        isClaimed: 1,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const payload = {
      dry_run: true,
      items: [
        {
          company: 'northstar-robotics',
          follows: [
            {
              company: 'pacificventures.ca',
              reason: 'Lead investor',
              both_ways: true,
            },
          ],
        },
      ],
    };

    const dryRes = await app.request(
      '/api/admin/company-follows/import',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${VALID_TOKEN}`,
        },
        body: JSON.stringify(payload),
      },
      env
    );
    expect(dryRes.status).toBe(200);
    const drySummary = (await dryRes.json()) as any;
    expect(drySummary.dryRun).toBe(true);
    expect(drySummary.created).toHaveLength(1);
    expect(drySummary.skipped).toHaveLength(0);
    expect(await db.select().from(schema.companyFollows)).toHaveLength(0);

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const realRes = await app.request(
        '/api/admin/company-follows/import',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${VALID_TOKEN}`,
          },
          body: JSON.stringify({ ...payload, dry_run: false }),
        },
        env
      );
      expect(realRes.status).toBe(200);
      const realSummary = (await realRes.json()) as any;
      expect(realSummary.dryRun).toBe(false);
      expect(realSummary.created).toHaveLength(1);
      expect(realSummary.skipped).toHaveLength(0);

      expect(await db.select().from(schema.companyFollows)).toHaveLength(2);

      const audits = await db
        .select()
        .from(schema.auditLogs)
        .where(eq(schema.auditLogs.action, 'admin_company_follows_import'));
      expect(audits).toHaveLength(1);
      expect(audits[0].actorUserId).toBe('api-import');

      const loggedImport = logSpy.mock.calls
        .map((args) => args[0])
        .find((msg) => typeof msg === 'string' && msg.includes('"admin_company_follows_import"'));
      expect(loggedImport).toBeDefined();
      expect(JSON.parse(loggedImport as string).actor).toBe('api-import');

      // Re-run reports skipped
      const dupRes = await app.request(
        '/api/admin/company-follows/import',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${VALID_TOKEN}`,
          },
          body: JSON.stringify({ ...payload, dry_run: false }),
        },
        env
      );
      expect(dupRes.status).toBe(200);
      const dupSummary = (await dupRes.json()) as any;
      expect(dupSummary.created).toHaveLength(0);
      expect(dupSummary.skipped).toHaveLength(1);
    } finally {
      logSpy.mockRestore();
    }
  });

  it('returns 401 when token is missing or wrong on both import routes', async () => {
    const endpoints = ['/api/admin/companies/import', '/api/admin/company-follows/import'];

    for (const path of endpoints) {
      // Missing Authorization header
      const missingRes = await app.request(
        path,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify([]),
        },
        env
      );
      expect(missingRes.status).toBe(401);

      // Wrong Bearer token
      const wrongRes = await app.request(
        path,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer completely-wrong-token',
          },
          body: JSON.stringify([]),
        },
        env
      );
      expect(wrongRes.status).toBe(401);

      // Unset ADMIN_IMPORT_TOKEN secret never accepts Bearer auth
      const envWithoutSecret: Env = { ...env, ADMIN_IMPORT_TOKEN: undefined };
      const unsetRes = await app.request(
        path,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${VALID_TOKEN}`,
          },
          body: JSON.stringify([]),
        },
        envWithoutSecret
      );
      expect(unsetRes.status).toBe(401);
    }
  });

  it('rejects the valid ADMIN_IMPORT_TOKEN with 401 on all other admin routes', async () => {
    const otherAdminRequests: Array<{ method: string; path: string; body?: unknown }> = [
      { method: 'GET', path: '/api/admin/overview' },
      { method: 'GET', path: '/api/admin/users' },
      { method: 'GET', path: '/api/admin/companies' },
      { method: 'GET', path: '/api/admin/reports' },
      { method: 'GET', path: '/api/admin/categories' },
      { method: 'POST', path: '/api/admin/categories', body: { name: 'Injected Category' } },
      {
        method: 'POST',
        path: '/api/admin/companies/cmp_any/assign-owner',
        body: { email: 'someone@example.com' },
      },
      {
        method: 'PATCH',
        path: '/api/admin/users/usr_any/status',
        body: { status: 'suspended' },
      },
      { method: 'GET', path: '/api/admin/companies/import' },
    ];

    for (const req of otherAdminRequests) {
      const res = await app.request(
        req.path,
        {
          method: req.method,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${VALID_TOKEN}`,
          },
          ...(req.body !== undefined ? { body: JSON.stringify(req.body) } : {}),
        },
        env
      );
      expect(res.status, `${req.method} ${req.path} must reject ADMIN_IMPORT_TOKEN`).toBe(401);
    }
  });

  it('falls back to requireAdmin session check when token is absent or invalid', async () => {
    const admin = await registerUser('Session Admin', 'session-admin@keylenta.com');
    await promoteToAdmin(admin.user.id);
    const regular = await registerUser('Regular User', 'regular@keylenta.com');

    // Valid admin session without Bearer token succeeds
    const adminRes = await app.request(
      '/api/admin/companies/import?dry_run=true',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: admin.cookie,
          'X-CSRF-Token': admin.csrfToken,
        },
        body: JSON.stringify([
          {
            slug: 'session-co',
            name: 'Session Co',
            website: 'https://sessionco.ca',
          },
        ]),
      },
      env
    );
    expect(adminRes.status).toBe(200);

    // Non-admin session with wrong Bearer token gets 403 from requireAdmin fallback
    const nonAdminRes = await app.request(
      '/api/admin/companies/import',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: regular.cookie,
          'X-CSRF-Token': regular.csrfToken,
          Authorization: 'Bearer wrong-token',
        },
        body: JSON.stringify([]),
      },
      env
    );
    expect(nonAdminRes.status).toBe(403);
  });
});
