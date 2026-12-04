import { Hono } from 'hono';
import { and, eq } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import type { AppContext } from '../env';
import * as schema from '../db/schema';

export interface PageSeoMeta {
  canonicalUrl: string;
  title: string;
  description: string;
  noindex: boolean;
}

const DEFAULT_TITLE = 'Keylenta — Earn access. Build connections.';
const DEFAULT_DESCRIPTION =
  'Professional networking, factual business announcements, and recipient-controlled three-level messaging access.';

const NOINDEX_PREFIXES = [
  '/login',
  '/signup',
  '/forgot-password',
  '/claim',
  '/feed',
  '/messages',
  '/network',
  '/profile',
  '/companies',
  '/notifications',
  '/settings',
  '/admin',
];

const STATIC_PUBLIC_META: Record<string, { title: string; description: string }> = {
  '/': {
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
  },
  '/announcements': {
    title: 'Business Announcements — Keylenta',
    description:
      'Explore factual business announcements, leadership updates, and company milestones on Keylenta.',
  },
  '/search': {
    title: 'Search Professionals & Companies — Keylenta',
    description: 'Discover professionals and companies on Keylenta.',
  },
  '/privacy': {
    title: 'Privacy Policy — Keylenta',
    description: 'Read the Keylenta Privacy Policy and how we protect your data.',
  },
  '/terms': {
    title: 'Terms of Service — Keylenta',
    description: 'Read the Keylenta Terms of Service.',
  },
};

export function getBaseUrl(appUrl?: string): string {
  const raw = (appUrl || 'https://keylenta.com').trim();
  return raw.replace(/\/+$/, '');
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function formatLastMod(timestampMs: number | null | undefined): string | null {
  if (!timestampMs || !Number.isFinite(timestampMs)) return null;
  try {
    return new Date(timestampMs).toISOString().split('T')[0];
  } catch {
    return null;
  }
}

export async function resolvePageSeoMeta(
  db: DrizzleD1Database<typeof schema>,
  pathname: string,
  baseUrl: string
): Promise<PageSeoMeta> {
  const normalizedPath = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');

  const staticMeta = STATIC_PUBLIC_META[normalizedPath];
  if (staticMeta) {
    return {
      canonicalUrl: `${baseUrl}${normalizedPath === '/' ? '/' : normalizedPath}`,
      title: staticMeta.title,
      description: staticMeta.description,
      noindex: false,
    };
  }

  if (NOINDEX_PREFIXES.some((prefix) => normalizedPath === prefix || normalizedPath.startsWith(`${prefix}/`))) {
    return {
      canonicalUrl: `${baseUrl}${normalizedPath}`,
      title: DEFAULT_TITLE,
      description: DEFAULT_DESCRIPTION,
      noindex: true,
    };
  }

  const profileMatch = normalizedPath.match(/^\/p\/([^/]+)$/);
  if (profileMatch) {
    const slug = decodeURIComponent(profileMatch[1]);
    const [user] = await db
      .select({
        slug: schema.users.slug,
        name: schema.users.name,
        headline: schema.users.headline,
        position: schema.users.position,
        companyName: schema.users.companyName,
      })
      .from(schema.users)
      .where(
        and(
          eq(schema.users.slug, slug),
          eq(schema.users.status, 'active'),
          eq(schema.users.isPublic, 1)
        )
      )
      .limit(1);

    if (!user) {
      return {
        canonicalUrl: `${baseUrl}/p/${encodeURIComponent(slug)}`,
        title: DEFAULT_TITLE,
        description: DEFAULT_DESCRIPTION,
        noindex: true,
      };
    }

    const roleParts = [user.position, user.companyName].filter(Boolean).join(' at ');
    const summary = user.headline || roleParts || 'Professional profile on Keylenta.';
    return {
      canonicalUrl: `${baseUrl}/p/${encodeURIComponent(user.slug)}`,
      title: `${user.name} — Keylenta`,
      description: summary.slice(0, 160),
      noindex: false,
    };
  }

  const companyMatch = normalizedPath.match(/^\/c\/([^/]+)$/);
  if (companyMatch) {
    const slug = decodeURIComponent(companyMatch[1]);
    const [company] = await db
      .select({
        slug: schema.companies.slug,
        name: schema.companies.name,
        description: schema.companies.description,
        industry: schema.companies.industry,
        headquarters: schema.companies.headquarters,
      })
      .from(schema.companies)
      .where(and(eq(schema.companies.slug, slug), eq(schema.companies.status, 'active')))
      .limit(1);

    if (!company) {
      return {
        canonicalUrl: `${baseUrl}/c/${encodeURIComponent(slug)}`,
        title: DEFAULT_TITLE,
        description: DEFAULT_DESCRIPTION,
        noindex: true,
      };
    }

    const fallbackDesc = [company.industry, company.headquarters].filter(Boolean).join(' · ');
    const summary = company.description || fallbackDesc || `${company.name} on Keylenta.`;
    return {
      canonicalUrl: `${baseUrl}/c/${encodeURIComponent(company.slug)}`,
      title: `${company.name} — Keylenta`,
      description: summary.slice(0, 160),
      noindex: false,
    };
  }

  // Unknown SPA fallback routes should not be indexed as duplicates of '/'
  return {
    canonicalUrl: `${baseUrl}/`,
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    noindex: true,
  };
}

export function injectSeoMetaIntoHtml(html: string, meta: PageSeoMeta): string {
  const safeTitle = escapeHtmlText(meta.title);
  const safeDesc = escapeHtmlAttr(meta.description);
  const safeCanonical = escapeHtmlAttr(meta.canonicalUrl);
  const safeAttrTitle = escapeHtmlAttr(meta.title);

  let updated = html;

  updated = updated.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  updated = updated.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${safeDesc}" />`
  );
  updated = updated.replace(
    /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:url" content="${safeCanonical}" />`
  );
  updated = updated.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${safeAttrTitle}" />`
  );
  updated = updated.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${safeDesc}" />`
  );
  updated = updated.replace(
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:title" content="${safeAttrTitle}" />`
  );
  updated = updated.replace(
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:description" content="${safeDesc}" />`
  );

  // Replace or insert <link rel="canonical" ...>
  if (/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i.test(updated)) {
    updated = updated.replace(
      /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
      `<link rel="canonical" href="${safeCanonical}" />`
    );
  } else {
    updated = updated.replace(
      /<\/head>/i,
      `    <link rel="canonical" href="${safeCanonical}" />\n  </head>`
    );
  }

  // Strip any existing robots meta, then add noindex if needed
  updated = updated.replace(/\s*<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/gi, '');
  if (meta.noindex) {
    updated = updated.replace(
      /<\/head>/i,
      `    <meta name="robots" content="noindex, nofollow" />\n  </head>`
    );
  }

  return updated;
}

export const seoRoutes = new Hono<AppContext>();

seoRoutes.get('/robots.txt', (c) => {
  const baseUrl = getBaseUrl(c.env.APP_URL);
  const body = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /mcp',
    'Disallow: /oauth/',
    'Disallow: /feed',
    'Disallow: /messages',
    'Disallow: /network',
    'Disallow: /profile',
    'Disallow: /companies',
    'Disallow: /notifications',
    'Disallow: /settings',
    'Disallow: /admin',
    '',
    `Sitemap: ${baseUrl}/sitemap.xml`,
    '',
  ].join('\n');

  return c.text(body, 200, {
    'Cache-Control': 'public, max-age=3600',
  });
});

seoRoutes.get('/sitemap.xml', async (c) => {
  const db = c.get('db');
  const baseUrl = getBaseUrl(c.env.APP_URL);

  const [activeCompanies, publicUsers] = await Promise.all([
    db
      .select({
        slug: schema.companies.slug,
        updatedAt: schema.companies.updatedAt,
      })
      .from(schema.companies)
      .where(eq(schema.companies.status, 'active')),
    db
      .select({
        slug: schema.users.slug,
        updatedAt: schema.users.updatedAt,
      })
      .from(schema.users)
      .where(and(eq(schema.users.status, 'active'), eq(schema.users.isPublic, 1))),
  ]);

  const urls: Array<{ loc: string; lastmod?: string | null; changefreq: string; priority: string }> = [
    { loc: `${baseUrl}/`, changefreq: 'weekly', priority: '1.0' },
    { loc: `${baseUrl}/announcements`, changefreq: 'daily', priority: '0.8' },
    { loc: `${baseUrl}/search`, changefreq: 'daily', priority: '0.7' },
    { loc: `${baseUrl}/privacy`, changefreq: 'yearly', priority: '0.3' },
    { loc: `${baseUrl}/terms`, changefreq: 'yearly', priority: '0.3' },
  ];

  for (const company of activeCompanies) {
    urls.push({
      loc: `${baseUrl}/c/${encodeURIComponent(company.slug)}`,
      lastmod: formatLastMod(company.updatedAt),
      changefreq: 'weekly',
      priority: '0.8',
    });
  }

  for (const user of publicUsers) {
    urls.push({
      loc: `${baseUrl}/p/${encodeURIComponent(user.slug)}`,
      lastmod: formatLastMod(user.updatedAt),
      changefreq: 'weekly',
      priority: '0.7',
    });
  }

  const xmlEntries = urls
    .map((entry) => {
      const lastmodTag = entry.lastmod ? `<lastmod>${escapeXml(entry.lastmod)}</lastmod>` : '';
      return `  <url><loc>${escapeXml(entry.loc)}</loc>${lastmodTag}<changefreq>${entry.changefreq}</changefreq><priority>${entry.priority}</priority></url>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${xmlEntries}\n</urlset>\n`;

  return c.body(xml, 200, {
    'Content-Type': 'application/xml; charset=utf-8',
    'Cache-Control': 'public, max-age=3600',
  });
});
