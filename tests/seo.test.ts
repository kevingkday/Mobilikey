import { describe, it, expect, beforeEach } from 'vitest';
import app from '../src/server/index';
import { createTestDb } from './test-db-helper';
import * as schema from '../src/server/db/schema';
import type { Env } from '../src/server/env';

const SAMPLE_INDEX_HTML = `<!DOCTYPE html>
<html lang="en">
  <head>
    <title>Keylenta — Earn access. Build connections.</title>
    <meta name="description" content="Default description" />
    <meta property="og:url" content="https://keylenta.com/" />
    <link rel="canonical" href="https://keylenta.com/" />
    <meta property="og:title" content="Keylenta — Earn access. Build connections." />
    <meta property="og:description" content="Default description" />
    <meta name="twitter:title" content="Keylenta — Earn access. Build connections." />
    <meta name="twitter:description" content="Default description" />
  </head>
  <body><div id="root"></div></body>
</html>`;

describe('SEO, Sitemap, Robots.txt & Canonical Metadata', () => {
  let db: ReturnType<typeof createTestDb>['db'];
  let env: Env;

  beforeEach(async () => {
    const setup = createTestDb();
    db = setup.db;

    const mockAssets: Fetcher = {
      fetch: async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (url.endsWith('/app.js')) {
          return new Response('console.log("ok");', {
            status: 200,
            headers: { 'Content-Type': 'application/javascript' },
          });
        }
        return new Response(SAMPLE_INDEX_HTML, {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      },
      connect: (() => {
        throw new Error('Not implemented');
      }) as Fetcher['connect'],
    };

    env = {
      DB: setup.d1,
      ASSETS: mockAssets,
      ENVIRONMENT: 'production',
      APP_URL: 'https://keylenta.com',
      EMAIL_PROVIDER: 'console',
    };

    const now = Date.UTC(2026, 11, 1);

    await db.insert(schema.users).values([
      {
        id: 'usr_pub',
        slug: 'alice-vance',
        email: 'alice@meridian.com',
        passwordHash: 'hash',
        emailVerifiedAt: now,
        name: 'Alice Vance',
        headline: 'Managing Director at Meridian Partners',
        isPublic: 1,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'usr_priv',
        slug: 'private-user',
        email: 'priv@meridian.com',
        passwordHash: 'hash',
        emailVerifiedAt: now,
        name: 'Private User',
        isPublic: 0,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'usr_susp',
        slug: 'suspended-user',
        email: 'susp@meridian.com',
        passwordHash: 'hash',
        emailVerifiedAt: now,
        name: 'Suspended User',
        isPublic: 1,
        status: 'suspended',
        createdAt: now,
        updatedAt: now,
      },
    ]);

    await db.insert(schema.companies).values([
      {
        id: 'cmp_1',
        slug: 'meridian-partners',
        name: 'Meridian Partners',
        description: 'Institutional advisory & capital partners.',
        industry: 'Financial Services',
        headquarters: 'Boston, MA',
        status: 'active',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cmp_susp',
        slug: 'suspended-co',
        name: 'Suspended Co',
        status: 'suspended',
        createdAt: now,
        updatedAt: now,
      },
    ]);
  });

  it('serves a valid XML sitemap at /sitemap.xml with public routes, companies, and public profiles only', async () => {
    const res = await app.request('/sitemap.xml', { method: 'GET' }, env);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/xml');

    const xml = await res.text();
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<loc>https://keylenta.com/</loc>');
    expect(xml).toContain('<loc>https://keylenta.com/announcements</loc>');
    expect(xml).toContain('<loc>https://keylenta.com/search</loc>');
    expect(xml).toContain('<loc>https://keylenta.com/privacy</loc>');
    expect(xml).toContain('<loc>https://keylenta.com/terms</loc>');
    expect(xml).toContain('<loc>https://keylenta.com/c/meridian-partners</loc>');
    expect(xml).toContain('<loc>https://keylenta.com/p/alice-vance</loc>');
    expect(xml).toContain('<lastmod>2026-12-01</lastmod>');

    expect(xml).not.toContain('private-user');
    expect(xml).not.toContain('suspended-user');
    expect(xml).not.toContain('suspended-co');
    expect(xml).not.toContain('/feed');
    expect(xml).not.toContain('/login');
  });

  it('serves /robots.txt pointing to https://keylenta.com/sitemap.xml and disallowing private/API paths', async () => {
    const res = await app.request('/robots.txt', { method: 'GET' }, env);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/plain');

    const text = await res.text();
    expect(text).toContain('Sitemap: https://keylenta.com/sitemap.xml');
    expect(text).toContain('Disallow: /api/');
    expect(text).toContain('Disallow: /feed');
    expect(text).toContain('Disallow: /admin');
  });

  it('injects unique canonical URLs and metadata for public profile and company pages', async () => {
    const profileRes = await app.request('/p/alice-vance', { method: 'GET' }, env);
    expect(profileRes.status).toBe(200);
    const profileHtml = await profileRes.text();
    expect(profileHtml).toContain('<link rel="canonical" href="https://keylenta.com/p/alice-vance" />');
    expect(profileHtml).toContain('<title>Alice Vance — Keylenta</title>');
    expect(profileHtml).toContain('Managing Director at Meridian Partners');
    expect(profileHtml).not.toContain('noindex');

    const companyRes = await app.request('/c/meridian-partners', { method: 'GET' }, env);
    expect(companyRes.status).toBe(200);
    const companyHtml = await companyRes.text();
    expect(companyHtml).toContain('<link rel="canonical" href="https://keylenta.com/c/meridian-partners" />');
    expect(companyHtml).toContain('<title>Meridian Partners — Keylenta</title>');
    expect(companyHtml).toContain('Institutional advisory &amp; capital partners.');
    expect(companyHtml).not.toContain('noindex');
  });

  it('adds noindex, nofollow on auth, authenticated app, private/missing profile, and unknown routes', async () => {
    for (const path of ['/login', '/feed', '/p/private-user', '/c/missing-co', '/nonexistent-page']) {
      const res = await app.request(path, { method: 'GET' }, env);
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html).toContain('<meta name="robots" content="noindex, nofollow" />');
    }
  });

  it('passes non-HTML static assets through untouched', async () => {
    const res = await app.request('/app.js', { method: 'GET' }, env);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/javascript');
    expect(await res.text()).toBe('console.log("ok");');
  });
});
