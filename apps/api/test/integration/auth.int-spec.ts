import { createHarness, type Harness, registerUser } from './harness';

describe('identity', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(() => h.close());

  it('registers, creates a personal billing account with the dev grant, and requires verification', async () => {
    const u = await registerUser(h, { verified: false });
    const me = await h.http().get('/v1/me').set({ Authorization: `Bearer ${u.token}` }).expect(200);
    expect(me.body.emailVerified).toBe(false);
    expect(me.body.workspaceMode).toBe('SIMPLE');

    const accounts = await h.http().get('/v1/billing/accounts').set({ Authorization: `Bearer ${u.token}` }).expect(200);
    expect(accounts.body).toHaveLength(1);
    expect(accounts.body[0].availableCredits).toBe(20);

    const token = h.mail.tokens.get(u.email)!;
    await h.http().get(`/v1/auth/verify-email?token=${token}`).expect(200);
    const after = await h.http().get('/v1/me').set({ Authorization: `Bearer ${u.token}` }).expect(200);
    expect(after.body.emailVerified).toBe(true);

    // Verification tokens are single-use.
    const reused = await h.http().get(`/v1/auth/verify-email?token=${token}`).expect(200);
    expect(reused.text).toContain('Link not valid');
  });

  it('rejects duplicate emails and wrong passwords without revealing which', async () => {
    const u = await registerUser(h);
    const dup = await h.http().post('/v1/auth/register').send({ email: u.email.toUpperCase(), password: 'another long password', displayName: 'X' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EMAIL_TAKEN');

    const bad = await h.http().post('/v1/auth/login').send({ email: u.email, password: 'wrong password!!' });
    expect(bad.status).toBe(401);
    const missing = await h.http().post('/v1/auth/login').send({ email: 'nobody@example.test', password: 'wrong password!!' });
    expect(missing.status).toBe(401);
    expect(missing.body.error.message).toBe(bad.body.error.message);
  });

  it('validates input with stable error codes', async () => {
    const res = await h.http().post('/v1/auth/register').send({ email: 'not-an-email', password: 'short', displayName: '' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(res.body.error.details.length).toBeGreaterThanOrEqual(3);
  });

  it('rotates refresh tokens and revokes the family on reuse', async () => {
    const u = await registerUser(h);
    const first = await h.http().post('/v1/auth/refresh').send({ refreshToken: u.refreshToken }).expect(200);
    expect(first.body.refreshToken).not.toBe(u.refreshToken);

    const reuse = await h.http().post('/v1/auth/refresh').send({ refreshToken: u.refreshToken });
    expect(reuse.status).toBe(401);
    expect(reuse.body.error.code).toBe('TOKEN_REUSED');

    // The legitimately rotated token is revoked too, because the family is compromised.
    const after = await h.http().post('/v1/auth/refresh').send({ refreshToken: first.body.refreshToken });
    expect(after.status).toBe(401);

    const audit = await h.prisma.auditEvent.count({ where: { actorUserId: u.id, action: 'auth.refresh_token_reuse' } });
    expect(audit).toBe(1);
  });

  it('requires authentication and revokes access for deleted accounts immediately', async () => {
    await h.http().get('/v1/projects').expect(401);
    const u = await registerUser(h);
    await h.prisma.user.update({ where: { id: u.id }, data: { deletedAt: new Date() } });
    const res = await h.http().get('/v1/me').set({ Authorization: `Bearer ${u.token}` });
    expect(res.status).toBe(401);
  });

  it('stores workspace mode as a preference over the same data', async () => {
    const u = await registerUser(h);
    const res = await h.http().patch('/v1/me/preferences').set({ Authorization: `Bearer ${u.token}` }).send({ workspaceMode: 'ADVANCED' }).expect(200);
    expect(res.body.workspaceMode).toBe('ADVANCED');
  });
});
