import { Hono } from 'hono';
import { createDb, type AppContext } from './env';
import { sessionMiddleware } from './middleware/auth';
import { csrfMiddleware } from './middleware/csrf';
import { authRoutes } from './routes/auth.routes';
import { usersRoutes } from './routes/users.routes';
import { companiesRoutes } from './routes/companies.routes';
import { messagesRoutes } from './routes/messages.routes';
import { announcementsRoutes } from './routes/announcements.routes';
import { searchRoutes } from './routes/search.routes';
import { notificationsRoutes } from './routes/notifications.routes';
import { adminRoutes } from './routes/admin.routes';
import { mcpRoutes } from './routes/mcp.routes';
import { oauthDiscoveryRoutes, oauthRoutes } from './routes/oauth.routes';
import {
  getBaseUrl,
  injectSeoMetaIntoHtml,
  resolvePageSeoMeta,
  seoRoutes,
} from './routes/seo.routes';

const app = new Hono<AppContext>();

// Attach Drizzle D1 instance and session/CSRF middleware to all /api/* routes
app.use('/api/*', async (c, next) => {
  c.set('db', createDb(c.env.DB));
  return next();
});

app.use('/mcp', async (c, next) => {
  c.set('db', createDb(c.env.DB));
  return next();
});

app.use('/oauth/*', async (c, next) => {
  c.set('db', createDb(c.env.DB));
  return next();
});

app.use('/.well-known/*', async (c, next) => {
  c.set('db', createDb(c.env.DB));
  return next();
});

app.use('/sitemap.xml', async (c, next) => {
  c.set('db', createDb(c.env.DB));
  return next();
});

app.use('/api/*', sessionMiddleware);
app.use('/api/*', csrfMiddleware);

app.get('/api/health', (c) => {
  return c.json({
    service: 'keylenta-api',
    status: 'ok',
    tagline: 'Earn access. Build connections.',
    timestamp: Date.now(),
  });
});

app.route('/api/auth', authRoutes);
app.route('/api/users', usersRoutes);
app.route('/api/companies', companiesRoutes);
app.route('/api/messages', messagesRoutes);
app.route('/api/announcements', announcementsRoutes);
app.route('/api/search', searchRoutes);
app.route('/api/notifications', notificationsRoutes);
app.route('/api/admin', adminRoutes);
app.route('/mcp', mcpRoutes);
app.route('/.well-known', oauthDiscoveryRoutes);
app.route('/oauth', oauthRoutes);
app.route('/', seoRoutes);

// Fallback for unknown API routes
app.all('/api/*', (c) => {
  return c.json({ error: 'API endpoint not found' }, 404);
});

// Serve static SPA assets when deployed to Cloudflare Workers, injecting per-route SEO metadata
app.all('*', async (c) => {
  if (c.env.ASSETS) {
    const assetResponse = await c.env.ASSETS.fetch(c.req.raw);
    const contentType = assetResponse.headers.get('content-type') || '';
    if (c.req.method === 'GET' && contentType.includes('text/html')) {
      const html = await assetResponse.text();
      const pathname = new URL(c.req.url).pathname;
      const meta = await resolvePageSeoMeta(
        createDb(c.env.DB),
        pathname,
        getBaseUrl(c.env.APP_URL)
      );
      const rewrittenHtml = injectSeoMetaIntoHtml(html, meta);
      const headers = new Headers(assetResponse.headers);
      headers.delete('content-length');
      return new Response(rewrittenHtml, {
        status: assetResponse.status,
        statusText: assetResponse.statusText,
        headers,
      });
    }
    return assetResponse;
  }
  return c.text('Keylenta Worker API is running.', 200);
});

export default app;

