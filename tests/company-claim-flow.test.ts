import { describe, it, expect, beforeEach, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import app from '../src/server/index';
import { createTestDb } from './test-db-helper';
import * as schema from '../src/server/db/schema';
import type { Env } from '../src/server/env';
import { sendTransactionalEmail } from '../src/server/services/email.service';

describe('Company Claim-by-Email Activation Flow (48-hour link)', () => {
  let env: Env;
  let db: ReturnType<typeof createTestDb>['db'];

  beforeEach(async () => {
    const setup = createTestDb();
    db = setup.db;
    env = {
      DB: setup.d1,
      ENVIRONMENT: 'development',
      APP_URL: 'https://keylenta.com',
      EMAIL_PROVIDER: 'console',
    };

    const now = Date.now();
    await db.insert(schema.companies).values({
      id: 'cmp_acme',
      slug: 'acme-robotics',
      name: 'Acme Robotics',
      website: 'https://www.acmerobotics.ca',
      industry: 'Robotics',
      headquarters: 'Vancouver, BC',
      isClaimed: 0,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });
  });

  it('rejects free-mail and mismatched corporate domains on claim-request', async () => {
    for (const badEmail of ['jane@gmail.com', 'jane@othercompany.ca']) {
      const res = await app.request(
        '/api/companies/cmp_acme/claim-request',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: badEmail }),
        },
        env
      );
      expect(res.status).toBe(403);
    }

    const tokens = await db.select().from(schema.companyClaimTokens);
    expect(tokens).toHaveLength(0);
  });

  it('sends a 48-hour activation link, auto-registers & logs in new user with an assigned password, claims the company, and allows changing the password', async () => {
    const emailSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    let rawToken = '';

    try {
      const reqRes = await app.request(
        '/api/companies/cmp_acme/claim-request',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'jane.doe@acmerobotics.ca' }),
        },
        env
      );
      expect(reqRes.status).toBe(200);
      const reqBody = (await reqRes.json()) as any;
      expect(reqBody.ok).toBe(true);
      expect(reqBody.message).toContain('48 hours');

      // Check 48-hour expiry in DB
      const tokenRows = await db.select().from(schema.companyClaimTokens);
      expect(tokenRows).toHaveLength(1);
      const ttlMs = tokenRows[0].expiresAt - tokenRows[0].createdAt;
      expect(ttlMs).toBe(48 * 60 * 60 * 1000);

      // Extract token from logged console email
      const emailLog = emailSpy.mock.calls
        .map((c) => String(c[0] || ''))
        .find((msg) => msg.includes('/claim?token='));
      expect(emailLog).toBeDefined();
      const match = emailLog!.match(/\/claim\?token=([a-f0-9]+)/i);
      expect(match).not.toBeNull();
      rawToken = match![1];
    } finally {
      emailSpy.mockRestore();
    }

    // Activate & claim via POST /api/companies/claim-verify
    const verifyRes = await app.request(
      '/api/companies/claim-verify',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: rawToken }),
      },
      env
    );

    expect(verifyRes.status).toBe(200);
    const setCookie = verifyRes.headers.get('set-cookie') || '';
    const sessionMatch = setCookie.match(/keylenta_session=[^;]+/);
    expect(sessionMatch).not.toBeNull();

    const data = (await verifyRes.json()) as any;
    expect(data.ok).toBe(true);
    expect(data.isNewUser).toBe(true);
    expect(typeof data.assignedPassword).toBe('string');
    expect(data.assignedPassword.length).toBeGreaterThanOrEqual(12);
    expect(data.user.email).toBe('jane.doe@acmerobotics.ca');
    expect(data.user.name).toBe('Jane Doe');
    expect(data.company.slug).toBe('acme-robotics');

    // Company is now claimed and user is owner
    const compRows = await db
      .select()
      .from(schema.companies)
      .where(eq(schema.companies.id, 'cmp_acme'));
    expect(compRows[0].isClaimed).toBe(1);

    const members = await db
      .select()
      .from(schema.companyMembers)
      .where(eq(schema.companyMembers.companyId, 'cmp_acme'));
    expect(members).toHaveLength(1);
    expect(members[0].userId).toBe(data.user.id);
    expect(members[0].role).toBe('owner');

    // User can log in with the assigned password
    const loginRes = await app.request(
      '/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'jane.doe@acmerobotics.ca',
          password: data.assignedPassword,
        }),
      },
      env
    );
    expect(loginRes.status).toBe(200);

    // User can change their assigned password using their active session
    const changePwRes = await app.request(
      '/api/auth/change-password',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: sessionMatch![0],
          'X-CSRF-Token': data.user.csrfToken,
        },
        body: JSON.stringify({
          currentPassword: data.assignedPassword,
          newPassword: 'MyNewPassword2026',
        }),
      },
      env
    );
    expect(changePwRes.status).toBe(200);

    // Reusing the same claim token fails
    const replayRes = await app.request(
      '/api/companies/claim-verify',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: rawToken }),
      },
      env
    );
    expect(replayRes.status).toBe(400);
  });

  it('rejects expired claim tokens (past 48 hours)', async () => {
    const emailSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    let rawToken = '';
    try {
      await app.request(
        '/api/companies/cmp_acme/claim-request',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'ops@acmerobotics.ca' }),
        },
        env
      );
      const emailLog = emailSpy.mock.calls
        .map((c) => String(c[0] || ''))
        .find((msg) => msg.includes('/claim?token='));
      rawToken = emailLog!.match(/\/claim\?token=([a-f0-9]+)/i)![1];
    } finally {
      emailSpy.mockRestore();
    }

    // Backdate expiresAt to simulate > 48 hours elapsed
    await db
      .update(schema.companyClaimTokens)
      .set({ expiresAt: Date.now() - 1000 });

    const expiredRes = await app.request(
      '/api/companies/claim-verify',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: rawToken }),
      },
      env
    );
    expect(expiredRes.status).toBe(400);
  });

  it('claims for an existing user without overwriting their password or returning an assignedPassword', async () => {
    // Sign up existing user first
    const signupRes = await app.request(
      '/api/auth/signup',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Alex Founder',
          email: 'alex@acmerobotics.ca',
          password: 'OriginalPassword99',
        }),
      },
      env
    );
    expect(signupRes.status).toBe(201);

    const emailSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    let rawToken = '';
    try {
      await app.request(
        '/api/companies/cmp_acme/claim-request',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'alex@acmerobotics.ca' }),
        },
        env
      );
      const emailLog = emailSpy.mock.calls
        .map((c) => String(c[0] || ''))
        .find((msg) => msg.includes('/claim?token='));
      rawToken = emailLog!.match(/\/claim\?token=([a-f0-9]+)/i)![1];
    } finally {
      emailSpy.mockRestore();
    }

    const verifyRes = await app.request(
      '/api/companies/claim-verify',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: rawToken }),
      },
      env
    );
    expect(verifyRes.status).toBe(200);
    const data = (await verifyRes.json()) as any;
    expect(data.isNewUser).toBe(false);
    expect(data.assignedPassword).toBeNull();

    // Original password still works
    const loginRes = await app.request(
      '/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'alex@acmerobotics.ca',
          password: 'OriginalPassword99',
        }),
      },
      env
    );
    expect(loginRes.status).toBe(200);
  });

  it('delivers transactional emails via SendGrid v3 API when EMAIL_PROVIDER is sendgrid', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 202 }));

    try {
      const result = await sendTransactionalEmail(
        {
          EMAIL_PROVIDER: 'sendgrid',
          EMAIL_FROM: 'notifications@keylenta.com',
          EMAIL_API_KEY: 'sg-test-placeholder-key',
        },
        {
          to: 'jane@acmerobotics.ca',
          subject: 'Claim Acme Robotics on Keylenta',
          text: 'Plain text body',
          html: '<p>HTML body</p>',
        }
      );

      expect(result).toEqual({
        delivered: true,
        provider: 'sendgrid',
        to: 'jane@acmerobotics.ca',
      });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const [url, init] = fetchSpy.mock.calls[0];
      expect(url).toBe('https://api.sendgrid.com/v3/mail/send');
      expect((init?.headers as Record<string, string>).Authorization).toBe(
        'Bearer sg-test-placeholder-key'
      );
      const parsedBody = JSON.parse(String(init?.body));
      expect(parsedBody.personalizations).toEqual([{ to: [{ email: 'jane@acmerobotics.ca' }] }]);
      expect(parsedBody.from).toEqual({ email: 'notifications@keylenta.com', name: 'Keylenta' });
      expect(parsedBody.content).toEqual([
        { type: 'text/plain', value: 'Plain text body' },
        { type: 'text/html', value: '<p>HTML body</p>' },
      ]);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
