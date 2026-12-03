import type { Context, Next } from 'hono';
import { getCookie } from 'hono/cookie';
import { eq, and, gt } from 'drizzle-orm';
import type { AppContext } from '../env';
import { sessions, users } from '../db/schema';
import { sha256Hex, timingSafeEqualStr } from '../services/auth.service';

export const SESSION_COOKIE_NAME = 'keylenta_session';
export const SYSTEM_IMPORT_ACTOR = 'api-import';

export async function sessionMiddleware(c: Context<AppContext>, next: Next) {
  c.set('user', null);
  const rawToken = getCookie(c, SESSION_COOKIE_NAME);
  if (!rawToken) {
    return next();
  }

  try {
    const tokenHash = await sha256Hex(rawToken);
    const now = Date.now();
    const db = c.get('db');

    const rows = await db
      .select({
        sessionId: sessions.id,
        csrfToken: sessions.csrfToken,
        expiresAt: sessions.expiresAt,
        userId: users.id,
        slug: users.slug,
        email: users.email,
        name: users.name,
        systemRole: users.systemRole,
        status: users.status,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(and(eq(sessions.sessionTokenHash, tokenHash), gt(sessions.expiresAt, now)))
      .limit(1);

    const row = rows[0];
    if (row && row.status === 'active') {
      c.set('user', {
        id: row.userId,
        slug: row.slug,
        email: row.email,
        name: row.name,
        systemRole: row.systemRole as 'user' | 'admin',
        status: row.status as 'active' | 'suspended' | 'deleted',
        sessionId: row.sessionId,
        csrfToken: row.csrfToken,
      });
    }
  } catch {
    // Proceed unauthenticated if database not yet migrated or token invalid
  }

  return next();
}

export async function requireAuth(c: Context<AppContext>, next: Next) {
  const user = c.get('user');
  if (!user) {
    return c.json({ error: 'Authentication required' }, 401);
  }
  if (user.status !== 'active') {
    return c.json({ error: 'Account is suspended or inactive' }, 403);
  }
  return next();
}

export async function requireAdmin(c: Context<AppContext>, next: Next) {
  const user = c.get('user');
  if (!user) {
    return c.json({ error: 'Authentication required' }, 401);
  }
  if (user.systemRole !== 'admin') {
    return c.json({ error: 'Administrator privileges required' }, 403);
  }
  return next();
}

async function verifyBearerTokenConstantTime(
  providedToken: string,
  expectedToken: string | undefined
): Promise<boolean> {
  if (!expectedToken || !providedToken) {
    return false;
  }
  const [providedHash, expectedHash] = await Promise.all([
    sha256Hex(providedToken),
    sha256Hex(expectedToken),
  ]);
  return timingSafeEqualStr(providedHash, expectedHash);
}

/**
 * Auth middleware scoped strictly to the two admin bulk import endpoints.
 * Accepts `Authorization: Bearer <ADMIN_IMPORT_TOKEN>` (constant-time compare)
 * and sets `importActor = "api-import"`, otherwise falls back to `requireAdmin`.
 */
export async function requireAdminOrImportToken(c: Context<AppContext>, next: Next) {
  const authHeader = c.req.header('Authorization') || '';
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  const providedToken = bearerMatch ? bearerMatch[1].trim() : '';

  if (await verifyBearerTokenConstantTime(providedToken, c.env.ADMIN_IMPORT_TOKEN)) {
    c.set('importActor', SYSTEM_IMPORT_ACTOR);
    return next();
  }

  return requireAdmin(c, next);
}

