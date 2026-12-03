import { Hono } from 'hono';
import { setCookie } from 'hono/cookie';
import { and, desc, eq, gt, isNull, or } from 'drizzle-orm';
import type { AppContext } from '../env';
import * as schema from '../db/schema';
import {
  createCompanySchema,
  updateCompanySchema,
  addCompanyMemberSchema,
  createCompanyFollowSchema,
  companyClaimRequestSchema,
  companyClaimVerifySchema,
} from '../../shared/validation';
import { requireAuth, SESSION_COOKIE_NAME } from '../middleware/auth';
import { checkRateLimit } from '../middleware/rateLimit';
import { AccessService } from '../services/access.service';
import {
  generateId,
  generateRandomToken,
  hashPassword,
  sha256Hex,
  slugify,
} from '../services/auth.service';
import {
  claimCompanyPage,
  createCompanyFollow,
  getFollowedCompaniesUpdates,
  listCompanyFollows,
  removeCompanyFollow,
} from '../services/company-follows.service';
import { sendTransactionalEmail } from '../services/email.service';
import { buildAuthenticatedUserPayload } from './auth.routes';
import { canEmailClaimCompany } from '../../shared/domain';
import { ACCESS_LEVELS, type AccessLevelValue } from '../../shared/constants';
import type { CompanyMemberRole, CompanyProfile, SocialLinks } from '../../shared/types';

const CLAIM_TOKEN_TTL_MS = 48 * 60 * 60 * 1000; // 48 hours
const CLAIM_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function generateReadablePassword(length = 16): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const all = upper + lower + digits;
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);

  const chars: string[] = [
    upper[bytes[0] % upper.length],
    lower[bytes[1] % lower.length],
    digits[bytes[2] % digits.length],
  ];
  for (let i = 3; i < length; i++) {
    chars.push(all[bytes[i] % all.length]);
  }
  // Fisher-Yates shuffle using additional random bytes
  const shuffleBytes = new Uint8Array(length);
  crypto.getRandomValues(shuffleBytes);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = shuffleBytes[i] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

function deriveDisplayNameFromEmail(email: string): string {
  const localPart = email.split('@')[0] || 'Member';
  const parts = localPart
    .split(/[._+-]+/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase());
  const joined = parts.join(' ').trim();
  return joined.length >= 2 ? joined.slice(0, 100) : 'Company Representative';
}

function parseSocialLinks(json: string | null | undefined): SocialLinks {
  if (!json) return {};
  try {
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === 'object' ? (parsed as SocialLinks) : {};
  } catch {
    return {};
  }
}

export const companiesRoutes = new Hono<AppContext>();

companiesRoutes.get('/', async (c) => {
  const db = c.get('db');
  const viewer = c.get('user');

  const rows = await db
    .select()
    .from(schema.companies)
    .where(eq(schema.companies.status, 'active'))
    .orderBy(desc(schema.companies.createdAt))
    .limit(50);

  const companiesList = await Promise.all(
    rows.map(async (comp) => {
      const flwRows = await db
        .select({ id: schema.follows.id })
        .from(schema.follows)
        .where(
          and(
            eq(schema.follows.targetType, 'company'),
            eq(schema.follows.targetCompanyId, comp.id)
          )
        );

      let isFollowing = false;
      let viewerAccessToCompany: AccessLevelValue = ACCESS_LEVELS.GENERAL;
      let viewerRole: CompanyMemberRole | null = null;

      if (viewer) {
        viewerAccessToCompany = await AccessService.getAccessLevel(
          db,
          viewer.id,
          'company',
          comp.id
        );
        const myFlw = await db
          .select({ id: schema.follows.id })
          .from(schema.follows)
          .where(
            and(
              eq(schema.follows.followerUserId, viewer.id),
              eq(schema.follows.targetType, 'company'),
              eq(schema.follows.targetCompanyId, comp.id)
            )
          )
          .limit(1);
        isFollowing = Boolean(myFlw[0]);

        const mem = await db
          .select({ role: schema.companyMembers.role })
          .from(schema.companyMembers)
          .where(
            and(
              eq(schema.companyMembers.companyId, comp.id),
              eq(schema.companyMembers.userId, viewer.id)
            )
          )
          .limit(1);
        if (mem[0]) {
          viewerRole = mem[0].role as CompanyMemberRole;
        }
      }

      return {
        id: comp.id,
        slug: comp.slug,
        name: comp.name,
        logoUrl: comp.logoUrl,
        description: comp.description,
        website: comp.website,
        industry: comp.industry,
        headquarters: comp.headquarters,
        companySize: comp.companySize,
        contactInfo: comp.contactInfo,
        contactEmail: comp.contactEmail,
        contactPhone: comp.contactPhone,
        socialLinks: parseSocialLinks(comp.socialLinksJson),
        isClaimed: Boolean(comp.isClaimed),
        status: comp.status as 'active' | 'suspended',
        createdAt: comp.createdAt,
        followerCount: flwRows.length,
        isFollowing,
        viewerAccessToCompany,
        viewerRole,
      } satisfies CompanyProfile;
    })
  );

  return c.json({ companies: companiesList });
});

companiesRoutes.post('/', requireAuth, async (c) => {
  const db = c.get('db');
  const viewer = c.get('user')!;
  const body = await c.req.json().catch(() => null);
  const parsed = createCompanySchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid company details' }, 400);
  }

  const d = parsed.data;
  const now = Date.now();
  const companyId = generateId('cmp');
  let slug = d.slug || slugify(d.name);

  // Ensure slug uniqueness
  const existingSlug = await db
    .select({ id: schema.companies.id })
    .from(schema.companies)
    .where(eq(schema.companies.slug, slug))
    .limit(1);
  if (existingSlug[0]) {
    slug = slugify(d.name);
  }

  await db.insert(schema.companies).values({
    id: companyId,
    slug,
    name: d.name,
    logoUrl: d.logoUrl || null,
    description: d.description,
    website: d.website,
    industry: d.industry,
    headquarters: d.headquarters,
    companySize: d.companySize,
    contactInfo: d.contactInfo,
    contactEmail: d.contactEmail || '',
    contactPhone: d.contactPhone || '',
    socialLinksJson: JSON.stringify(d.socialLinks || {}),
    status: 'active',
    createdAt: now,
    updatedAt: now,
  });

  await db.insert(schema.companyMembers).values({
    id: generateId('cm'),
    companyId,
    userId: viewer.id,
    role: 'owner',
    createdAt: now,
  });

  await db.insert(schema.auditLogs).values({
    id: generateId('aud'),
    actorUserId: viewer.id,
    action: 'company_created',
    targetType: 'company',
    targetId: companyId,
    metadataJson: JSON.stringify({ name: d.name, slug }),
    createdAt: now,
  });

  return c.json({ companyId, slug }, 201);
});

companiesRoutes.get('/:slugOrId', async (c) => {
  const db = c.get('db');
  const viewer = c.get('user');
  const slugOrId = c.req.param('slugOrId');

  const rows = await db
    .select()
    .from(schema.companies)
    .where(
      and(
        eq(schema.companies.status, 'active'),
        or(eq(schema.companies.slug, slugOrId), eq(schema.companies.id, slugOrId))
      )
    )
    .limit(1);

  const comp = rows[0];
  if (!comp) {
    return c.json({ error: 'Company profile not found.' }, 404);
  }

  const flwRows = await db
    .select({ id: schema.follows.id })
    .from(schema.follows)
    .where(
      and(
        eq(schema.follows.targetType, 'company'),
        eq(schema.follows.targetCompanyId, comp.id)
      )
    );

  let isFollowing = false;
  let viewerAccessToCompany: AccessLevelValue = ACCESS_LEVELS.GENERAL;
  let viewerRole: CompanyMemberRole | null = null;

  if (viewer) {
    viewerAccessToCompany = await AccessService.getAccessLevel(
      db,
      viewer.id,
      'company',
      comp.id
    );
    const myFlw = await db
      .select({ id: schema.follows.id })
      .from(schema.follows)
      .where(
        and(
          eq(schema.follows.followerUserId, viewer.id),
          eq(schema.follows.targetType, 'company'),
          eq(schema.follows.targetCompanyId, comp.id)
        )
      )
      .limit(1);
    isFollowing = Boolean(myFlw[0]);

    const mem = await db
      .select({ role: schema.companyMembers.role })
      .from(schema.companyMembers)
      .where(
        and(
          eq(schema.companyMembers.companyId, comp.id),
          eq(schema.companyMembers.userId, viewer.id)
        )
      )
      .limit(1);
    if (mem[0]) {
      viewerRole = mem[0].role as CompanyMemberRole;
    }
  }

  // Fetch company members
  const memberRows = await db
    .select({
      id: schema.companyMembers.id,
      userId: schema.users.id,
      userName: schema.users.name,
      userSlug: schema.users.slug,
      userHeadline: schema.users.headline,
      userAvatarUrl: schema.users.avatarUrl,
      role: schema.companyMembers.role,
      createdAt: schema.companyMembers.createdAt,
    })
    .from(schema.companyMembers)
    .innerJoin(schema.users, eq(schema.companyMembers.userId, schema.users.id))
    .where(eq(schema.companyMembers.companyId, comp.id));

  // If viewer is company owner or admin, also load company followers with their inbox access level
  let companyFollowers: CompanyProfile['followers'] = undefined;
  if (viewerRole === 'owner' || viewerRole === 'admin') {
    const rawFollowers = await db
      .select({
        userId: schema.users.id,
        userName: schema.users.name,
        userSlug: schema.users.slug,
        userHeadline: schema.users.headline,
        userCompany: schema.users.companyName,
        userAvatarUrl: schema.users.avatarUrl,
        followedAt: schema.follows.createdAt,
      })
      .from(schema.follows)
      .innerJoin(schema.users, eq(schema.follows.followerUserId, schema.users.id))
      .where(
        and(
          eq(schema.follows.targetType, 'company'),
          eq(schema.follows.targetCompanyId, comp.id)
        )
      )
      .orderBy(desc(schema.follows.createdAt));

    companyFollowers = await Promise.all(
      rawFollowers.map(async (f) => ({
        ...f,
        accessLevelToCompany: await AccessService.getAccessLevel(
          db,
          f.userId,
          'company',
          comp.id
        ),
      }))
    );
  }

  // Fetch recent announcements for this company
  const recentAnnouncements = await db
    .select({
      id: schema.announcements.id,
      companyId: schema.announcements.companyId,
      authorUserId: schema.announcements.authorUserId,
      authorName: schema.users.name,
      authorSlug: schema.users.slug,
      authorHeadline: schema.users.headline,
      authorAvatarUrl: schema.users.avatarUrl,
      categoryId: schema.announcements.categoryId,
      categoryName: schema.announcementCategories.name,
      categorySlug: schema.announcementCategories.slug,
      body: schema.announcements.body,
      externalUrl: schema.announcements.externalUrl,
      moderationStatus: schema.announcements.moderationStatus,
      createdAt: schema.announcements.createdAt,
    })
    .from(schema.announcements)
    .innerJoin(
      schema.announcementCategories,
      eq(schema.announcements.categoryId, schema.announcementCategories.id)
    )
    .innerJoin(schema.users, eq(schema.announcements.authorUserId, schema.users.id))
    .where(
      and(
        eq(schema.announcements.companyId, comp.id),
        eq(schema.announcements.moderationStatus, 'published')
      )
    )
    .orderBy(desc(schema.announcements.createdAt))
    .limit(20);

  const [{ follows: companyFollows, followedBy: companyFollowedBy }, followedCompaniesUpdates] =
    await Promise.all([
      listCompanyFollows(db, comp.id),
      getFollowedCompaniesUpdates(db, comp.id, 15),
    ]);

  const profile: CompanyProfile = {
    id: comp.id,
    slug: comp.slug,
    name: comp.name,
    logoUrl: comp.logoUrl,
    description: comp.description,
    website: comp.website,
    industry: comp.industry,
    headquarters: comp.headquarters,
    companySize: comp.companySize,
    contactInfo: comp.contactInfo,
    contactEmail: comp.contactEmail,
    contactPhone: comp.contactPhone,
    socialLinks: parseSocialLinks(comp.socialLinksJson),
    isClaimed: Boolean(comp.isClaimed),
    status: comp.status as 'active' | 'suspended',
    createdAt: comp.createdAt,
    followerCount: flwRows.length,
    isFollowing,
    viewerAccessToCompany,
    viewerRole,
    members: memberRows.map((m) => ({
      ...m,
      role: m.role as CompanyMemberRole,
    })),
    followers: companyFollowers,
    companyFollows,
    companyFollowedBy,
  };

  return c.json({
    company: profile,
    followedCompaniesUpdates,
    announcements: recentAnnouncements.map((a) => ({
      ...a,
      companyName: comp.name,
      companySlug: comp.slug,
      companyLogoUrl: comp.logoUrl,
      companyIndustry: comp.industry,
      moderationStatus: a.moderationStatus as 'published' | 'flagged' | 'removed',
      isFollowingCompany: isFollowing,
    })),
  });
});

companiesRoutes.put('/:id', requireAuth, async (c) => {
  const db = c.get('db');
  const viewer = c.get('user')!;
  const companyId = c.req.param('id')!;

  const isAdmin = await AccessService.isCompanyInboxAdmin(db, viewer.id, companyId);
  if (!isAdmin) {
    return c.json({ error: 'Only company owners and administrators may update company settings.' }, 403);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = updateCompanySchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid company update' }, 400);
  }

  const d = parsed.data;
  const now = Date.now();
  await db
    .update(schema.companies)
    .set({
      name: d.name,
      ...(d.logoUrl !== undefined ? { logoUrl: d.logoUrl || null } : {}),
      ...(d.description !== undefined ? { description: d.description } : {}),
      ...(d.website !== undefined ? { website: d.website } : {}),
      ...(d.industry !== undefined ? { industry: d.industry } : {}),
      ...(d.headquarters !== undefined ? { headquarters: d.headquarters } : {}),
      ...(d.companySize !== undefined ? { companySize: d.companySize } : {}),
      ...(d.contactInfo !== undefined ? { contactInfo: d.contactInfo } : {}),
      ...(d.contactEmail !== undefined ? { contactEmail: d.contactEmail } : {}),
      ...(d.contactPhone !== undefined ? { contactPhone: d.contactPhone } : {}),
      ...(d.socialLinks !== undefined
        ? { socialLinksJson: JSON.stringify(d.socialLinks) }
        : {}),
      updatedAt: now,
    })
    .where(eq(schema.companies.id, companyId));

  return c.json({ ok: true });
});

companiesRoutes.post('/:id/members', requireAuth, async (c) => {
  const db = c.get('db');
  const viewer = c.get('user')!;
  const companyId = c.req.param('id')!;

  const isAdmin = await AccessService.isCompanyInboxAdmin(db, viewer.id, companyId);
  if (!isAdmin) {
    return c.json({ error: 'Only company owners and administrators can add team members.' }, 403);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = addCompanyMemberSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid member details' }, 400);
  }

  const targetEmail = parsed.data.email.toLowerCase().trim();
  const userRows = await db
    .select()
    .from(schema.users)
    .where(and(eq(schema.users.email, targetEmail), eq(schema.users.status, 'active')))
    .limit(1);

  const targetUser = userRows[0];
  if (!targetUser) {
    return c.json(
      { error: 'No active Keylenta professional account found with that email address.' },
      404
    );
  }

  const existing = await db
    .select()
    .from(schema.companyMembers)
    .where(
      and(
        eq(schema.companyMembers.companyId, companyId),
        eq(schema.companyMembers.userId, targetUser.id)
      )
    )
    .limit(1);

  if (existing[0]) {
    await db
      .update(schema.companyMembers)
      .set({ role: parsed.data.role })
      .where(eq(schema.companyMembers.id, existing[0].id));
    return c.json({ ok: true, updated: true });
  }

  await db.insert(schema.companyMembers).values({
    id: generateId('cm'),
    companyId,
    userId: targetUser.id,
    role: parsed.data.role,
    createdAt: Date.now(),
  });

  return c.json({ ok: true, added: true }, 201);
});

companiesRoutes.delete('/:id/members/:memberId', requireAuth, async (c) => {
  const db = c.get('db');
  const viewer = c.get('user')!;
  const companyId = c.req.param('id')!;
  const memberId = c.req.param('memberId')!;

  const isAdmin = await AccessService.isCompanyInboxAdmin(db, viewer.id, companyId);
  if (!isAdmin) {
    return c.json({ error: 'Only company owners and administrators can remove team members.' }, 403);
  }

  const targetMem = await db
    .select()
    .from(schema.companyMembers)
    .where(
      and(
        eq(schema.companyMembers.id, memberId),
        eq(schema.companyMembers.companyId, companyId)
      )
    )
    .limit(1);

  if (!targetMem[0]) {
    return c.json({ error: 'Member not found.' }, 404);
  }

  if (targetMem[0].role === 'owner') {
    return c.json({ error: 'Cannot remove the primary company owner.' }, 400);
  }

  await db.delete(schema.companyMembers).where(eq(schema.companyMembers.id, memberId));
  return c.json({ ok: true });
});

companiesRoutes.post('/:id/follows', requireAuth, async (c) => {
  const db = c.get('db');
  const viewer = c.get('user')!;
  const companyId = c.req.param('id')!;

  const isCompanyAdmin = await AccessService.isCompanyInboxAdmin(db, viewer.id, companyId);
  const isPlatformAdmin = viewer.systemRole === 'admin';
  if (!isCompanyAdmin && !isPlatformAdmin) {
    return c.json(
      { error: 'Only company owners/administrators or platform admins can manage company follows.' },
      403
    );
  }

  const body = await c.req.json().catch(() => null);
  const parsed = createCompanyFollowSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid follow request' }, 400);
  }

  const targetCompany = await db
    .select({ id: schema.companies.id })
    .from(schema.companies)
    .where(eq(schema.companies.id, parsed.data.followedCompanyId))
    .limit(1);
  if (!targetCompany[0]) {
    return c.json({ error: 'Target company not found.' }, 404);
  }

  const source = isPlatformAdmin && !isCompanyAdmin ? 'admin_seeded' : isPlatformAdmin ? 'admin_seeded' : 'user';
  const result = await createCompanyFollow(db, {
    followerCompanyId: companyId,
    followedCompanyId: parsed.data.followedCompanyId,
    source,
    reason: isPlatformAdmin ? parsed.data.reason : null,
    sourceUrl: isPlatformAdmin ? parsed.data.sourceUrl : null,
    bothWays: isPlatformAdmin ? parsed.data.bothWays : false,
  });

  if (result.error) {
    return c.json({ error: result.error }, 400);
  }

  return c.json(
    {
      ok: true,
      created: result.created,
      reverseCreated: result.reverseCreated,
    },
    201
  );
});

companiesRoutes.delete('/:id/follows/:followedCompanyId', requireAuth, async (c) => {
  const db = c.get('db');
  const viewer = c.get('user')!;
  const companyId = c.req.param('id')!;
  const followedCompanyId = c.req.param('followedCompanyId')!;

  const isCompanyAdmin = await AccessService.isCompanyInboxAdmin(db, viewer.id, companyId);
  const isPlatformAdmin = viewer.systemRole === 'admin';
  if (!isCompanyAdmin && !isPlatformAdmin) {
    return c.json(
      { error: 'Only company owners/administrators or platform admins can remove company follows.' },
      403
    );
  }

  const removed = await removeCompanyFollow(db, companyId, followedCompanyId);
  if (!removed) {
    return c.json({ error: 'Follow relationship not found.' }, 404);
  }

  return c.json({ ok: true });
});

companiesRoutes.post('/claim-verify', async (c) => {
  const db = c.get('db');
  const body = await c.req.json().catch(() => null);
  const parsed = companyClaimVerifySchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || 'Invalid activation link.' },
      400
    );
  }

  const now = Date.now();
  const tokenHash = await sha256Hex(parsed.data.token);
  const tokenRows = await db
    .select()
    .from(schema.companyClaimTokens)
    .where(
      and(
        eq(schema.companyClaimTokens.tokenHash, tokenHash),
        isNull(schema.companyClaimTokens.usedAt),
        gt(schema.companyClaimTokens.expiresAt, now)
      )
    )
    .limit(1);

  const claimRecord = tokenRows[0];
  if (!claimRecord) {
    return c.json(
      {
        error:
          'This activation link is invalid, has already been used, or has expired (links are valid for 48 hours).',
      },
      400
    );
  }

  const compRows = await db
    .select()
    .from(schema.companies)
    .where(eq(schema.companies.id, claimRecord.companyId))
    .limit(1);

  const company = compRows[0];
  if (!company) {
    return c.json({ error: 'Company page not found.' }, 404);
  }
  if (company.isClaimed) {
    return c.json({ error: 'This company page has already been claimed.' }, 400);
  }

  const domainCheck = canEmailClaimCompany(claimRecord.email, company.website);
  if (!domainCheck.allowed) {
    return c.json(
      { error: domainCheck.reason || 'Email domain does not match this company.' },
      403
    );
  }

  const normalizedEmail = claimRecord.email.trim().toLowerCase();
  const existingUsers = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, normalizedEmail))
    .limit(1);

  let userId: string;
  let isNewUser = false;
  let assignedPassword: string | null = null;

  if (existingUsers[0]) {
    const existing = existingUsers[0];
    if (existing.status !== 'active') {
      return c.json({ error: 'This account has been suspended or deactivated.' }, 403);
    }
    userId = existing.id;
    if (!existing.emailVerifiedAt) {
      await db
        .update(schema.users)
        .set({ emailVerifiedAt: now, updatedAt: now })
        .where(eq(schema.users.id, userId));
    }
  } else {
    isNewUser = true;
    userId = generateId('usr');
    assignedPassword = generateReadablePassword(16);
    const passwordHash = await hashPassword(assignedPassword);
    const displayName = deriveDisplayNameFromEmail(normalizedEmail);
    const slug = slugify(displayName);

    await db.insert(schema.users).values({
      id: userId,
      slug,
      email: normalizedEmail,
      passwordHash,
      emailVerifiedAt: now,
      name: displayName,
      headline: '',
      biography: '',
      location: '',
      companyName: company.name,
      position: '',
      website: company.website,
      industry: company.industry,
      socialLinksJson: '{}',
      avatarUrl: null,
      isPublic: 1,
      allowLevel1Messages: 1,
      systemRole: 'user',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });
  }

  const claimOutcome = await claimCompanyPage(db, {
    companyId: company.id,
    userId,
    userEmail: normalizedEmail,
  });

  if (!claimOutcome.ok) {
    return c.json({ error: claimOutcome.error }, claimOutcome.status as 400 | 403 | 404);
  }

  await db
    .update(schema.companyClaimTokens)
    .set({ usedAt: now })
    .where(eq(schema.companyClaimTokens.id, claimRecord.id));

  // Create authenticated session and set cookie
  const rawSessionToken = generateRandomToken(32);
  const sessionTokenHash = await sha256Hex(rawSessionToken);
  const csrfToken = generateRandomToken(24);
  const ip = c.req.header('CF-Connecting-IP') || '127.0.0.1';

  await db.insert(schema.sessions).values({
    id: generateId('ses'),
    userId,
    sessionTokenHash,
    csrfToken,
    ipAddress: ip,
    userAgent: c.req.header('User-Agent') || '',
    expiresAt: now + CLAIM_SESSION_TTL_MS,
    createdAt: now,
  });

  const isProd = c.env.ENVIRONMENT === 'production';
  setCookie(c, SESSION_COOKIE_NAME, rawSessionToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'Lax',
    path: '/',
    maxAge: 30 * 24 * 60 * 60,
  });

  const authenticatedUser = await buildAuthenticatedUserPayload(db, userId, csrfToken);

  return c.json({
    ok: true,
    isNewUser,
    assignedPassword,
    user: authenticatedUser,
    company: {
      id: company.id,
      slug: company.slug,
      name: company.name,
    },
  });
});

companiesRoutes.post('/:id/claim-request', async (c) => {
  const db = c.get('db');
  const companyId = c.req.param('id')!;
  const ip = c.req.header('CF-Connecting-IP') || '127.0.0.1';

  const rate = await checkRateLimit(db, `claim_req:${ip}`, 10, 15 * 60 * 1000);
  if (!rate.allowed) {
    return c.json(
      { error: 'Too many claim requests. Please wait a few minutes and try again.' },
      429
    );
  }

  const body = await c.req.json().catch(() => null);
  const parsed = companyClaimRequestSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || 'Please enter a valid corporate email address.' },
      400
    );
  }

  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const compRows = await db
    .select()
    .from(schema.companies)
    .where(eq(schema.companies.id, companyId))
    .limit(1);

  const company = compRows[0];
  if (!company) {
    return c.json({ error: 'Company page not found.' }, 404);
  }
  if (company.isClaimed) {
    return c.json({ error: 'This company page has already been claimed.' }, 400);
  }

  const domainCheck = canEmailClaimCompany(normalizedEmail, company.website);
  if (!domainCheck.allowed) {
    return c.json(
      { error: domainCheck.reason || 'Email domain does not match this company.' },
      403
    );
  }

  const now = Date.now();
  const rawToken = generateRandomToken(32);
  const tokenHash = await sha256Hex(rawToken);
  const expiresAt = now + CLAIM_TOKEN_TTL_MS;

  await db.insert(schema.companyClaimTokens).values({
    id: generateId('cclm'),
    companyId: company.id,
    email: normalizedEmail,
    tokenHash,
    expiresAt,
    createdAt: now,
  });

  const appUrl = (c.env.APP_URL || 'https://keylenta.com').replace(/\/$/, '');
  const claimUrl = `${appUrl}/claim?token=${encodeURIComponent(rawToken)}`;

  await sendTransactionalEmail(c.env, {
    to: normalizedEmail,
    subject: `Claim ${company.name} on Keylenta`,
    text: [
      `Hello,`,
      ``,
      `Click the link below to activate your Keylenta account and claim the company page for ${company.name}:`,
      claimUrl,
      ``,
      `This link is valid for 48 hours and can only be used once.`,
      `If you did not request this, you can safely ignore this email.`,
      ``,
      `— Keylenta`,
    ].join('\n'),
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #E2E8F0; border-radius: 6px; background: #FFFFFF; color: #1F2937;">
        <div style="background: #243B53; color: #FFFFFF; padding: 16px 20px; border-radius: 6px 6px 0 0;">
          <div style="font-size: 16px; font-weight: 700;">Claim ${company.name} on Keylenta</div>
        </div>
        <div style="padding: 20px; font-size: 14px; line-height: 1.6;">
          <p style="margin-top: 0;">Click the button below to activate your account and manage the <strong>${company.name}</strong> page on Keylenta.</p>
          <p style="margin: 20px 0;">
            <a href="${claimUrl}" style="display: inline-block; background: #243B53; color: #FFFFFF; text-decoration: none; font-size: 13px; font-weight: 600; padding: 10px 18px; border-radius: 4px;">
              Activate &amp; Claim ${company.name}
            </a>
          </p>
          <p style="font-size: 12px; color: #64748B;">This link is valid for 48 hours and can only be used once. If you did not request this, you can safely ignore this email.</p>
        </div>
      </div>
    `,
  });

  return c.json({
    ok: true,
    message: `Activation link sent to ${normalizedEmail}. The link is valid for 48 hours.`,
  });
});

companiesRoutes.post('/:id/claim', requireAuth, async (c) => {
  const db = c.get('db');
  const viewer = c.get('user')!;
  const companyId = c.req.param('id')!;

  const userRows = await db
    .select({ emailVerifiedAt: schema.users.emailVerifiedAt })
    .from(schema.users)
    .where(eq(schema.users.id, viewer.id))
    .limit(1);

  if (!userRows[0]?.emailVerifiedAt) {
    return c.json(
      { error: 'Please verify your email address before claiming a company page.' },
      403
    );
  }

  const outcome = await claimCompanyPage(db, {
    companyId,
    userId: viewer.id,
    userEmail: viewer.email,
  });

  if (!outcome.ok) {
    return c.json({ error: outcome.error }, outcome.status as 400 | 403 | 404);
  }

  return c.json({ ok: true });
});
