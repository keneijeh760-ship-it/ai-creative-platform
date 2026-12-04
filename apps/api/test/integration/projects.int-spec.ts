import { randomUUID } from 'node:crypto';
import {
  acquireLease,
  auth,
  command,
  createHarness,
  createProject,
  currentRevision,
  type Harness,
  registerUser,
  SAMPLE_BRIEF,
} from './harness';

describe('projects, command bus and leases', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(() => h.close());

  it('creates projects with explicit individual ownership, idempotently', async () => {
    const u = await registerUser(h);
    const key = randomUUID();
    const a = await h.http().post('/v1/projects').set(auth(u)).send({ name: 'Campaign', idempotencyKey: key }).expect(201);
    const b = await h.http().post('/v1/projects').set(auth(u)).send({ name: 'Campaign', idempotencyKey: key }).expect(201);
    expect(b.body.id).toBe(a.body.id);
    expect(a.body.owner).toEqual({ type: 'USER', id: u.id, name: 'Test User' });
    expect(a.body.revision).toBe(1);
    expect(a.body.graphSchemaVersion).toBe(1);
    const list = await h.http().get('/v1/projects').set(auth(u)).expect(200);
    expect(list.body.map((p: { id: string }) => p.id)).toContain(a.body.id);
  });

  it('isolates tenants: other users cannot see, edit or lock a project', async () => {
    const owner = await registerUser(h);
    const other = await registerUser(h);
    const p = await createProject(h, owner);

    await h.http().get(`/v1/projects/${p.id}`).set(auth(other)).expect(404);
    const lease = await h.http().post(`/v1/projects/${p.id}/lease`).set(auth(other)).send({ sessionId: randomUUID() });
    expect(lease.status).toBe(404);
    const cmd = await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(other))
      .send(command('UpdateBrief', SAMPLE_BRIEF, { expectedRevision: 1, leaseToken: 'x'.repeat(32) }));
    expect(cmd.status).toBe(404);
    const list = await h.http().get('/v1/projects').set(auth(other)).expect(200);
    expect(list.body.map((x: { id: string }) => x.id)).not.toContain(p.id);
    await h.http().get(`/v1/projects/${p.id}/operations`).set(auth(other)).expect(404);
  });

  it('requires an edit lease, enforces one editing session, and rejects stale tokens', async () => {
    const u = await registerUser(h);
    const p = await createProject(h, u);

    const noLease = await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u))
      .send(command('UpdateBrief', SAMPLE_BRIEF, { expectedRevision: 1, leaseToken: null }));
    expect(noLease.status).toBe(409);
    expect(noLease.body.error.code).toBe('LEASE_REQUIRED');

    const token = await acquireLease(h, u, p.id, 'session-one-123');
    const second = await h.http().post(`/v1/projects/${p.id}/lease`).set(auth(u)).send({ sessionId: 'session-two-456' });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('LEASE_HELD_BY_OTHER');

    await h.http().post(`/v1/projects/${p.id}/lease/heartbeat`).set(auth(u)).send({ leaseToken: token }).expect(200);
    const detail = await h.http().get(`/v1/projects/${p.id}`).set(auth(u)).set('X-Lease-Token', token).expect(200);
    expect(detail.body.lease).toMatchObject({ held: true, heldByMe: true });

    // Expired leases can be taken over; the old token then fails.
    await h.prisma.projectEditLease.update({ where: { projectId: p.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const takeover = await acquireLease(h, u, p.id, 'session-two-456');
    const stale = await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u))
      .send(command('UpdateBrief', SAMPLE_BRIEF, { expectedRevision: 1, leaseToken: token }));
    expect(stale.body.error.code).toBe('LEASE_REQUIRED');
    const ok = await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u))
      .send(command('UpdateBrief', SAMPLE_BRIEF, { expectedRevision: 1, leaseToken: takeover }));
    expect(ok.status).toBe(200);
  });

  it('applies commands with revisions, idempotent replay and operation history', async () => {
    const u = await registerUser(h);
    const p = await createProject(h, u);
    const lease = await acquireLease(h, u, p.id);
    const key = randomUUID();

    const first = await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u))
      .send(command('UpdateBrief', SAMPLE_BRIEF, { expectedRevision: 1, leaseToken: lease, idempotencyKey: key })).expect(200);
    expect(first.body).toMatchObject({ revision: 2, replayed: false, result: { briefVersion: 1 } });

    const replay = await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u))
      .send(command('UpdateBrief', SAMPLE_BRIEF, { expectedRevision: 1, leaseToken: lease, idempotencyKey: key })).expect(200);
    expect(replay.body).toMatchObject({ operationId: first.body.operationId, revision: 2, replayed: true });
    expect(await currentRevision(h, p.id)).toBe(2);

    const mismatch = await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u))
      .send(command('ArchiveProject', {}, { expectedRevision: 2, leaseToken: lease, idempotencyKey: key }));
    expect(mismatch.body.error.code).toBe('IDEMPOTENCY_MISMATCH');

    const stale = await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u))
      .send(command('UpdateProjectMetadata', { name: 'Renamed' }, { expectedRevision: 1, leaseToken: lease }));
    expect(stale.status).toBe(409);
    expect(stale.body.error).toMatchObject({ code: 'REVISION_CONFLICT', details: { currentRevision: 2 } });

    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u))
      .send(command('UpdateProjectMetadata', { name: 'Renamed' }, { expectedRevision: 2, leaseToken: lease })).expect(200);

    const ops = await h.http().get(`/v1/projects/${p.id}/operations`).set(auth(u)).expect(200);
    expect(ops.body.map((o: { commandType: string }) => o.commandType)).toEqual(['UpdateProjectMetadata', 'UpdateBrief', 'CreateProject']);
    expect(ops.body[0]).toMatchObject({ revision: 3, reversible: true, actorType: 'USER', summary: 'Renamed project to "Renamed"' });

    const detail = await h.http().get(`/v1/projects/${p.id}`).set(auth(u)).expect(200);
    expect(detail.body.name).toBe('Renamed');
    expect(detail.body.brief).toMatchObject({ version: 1, text: SAMPLE_BRIEF.text, mustInclude: ['the charger'] });
  });

  it('rejects malformed payloads and unknown fields', async () => {
    const u = await registerUser(h);
    const p = await createProject(h, u);
    const lease = await acquireLease(h, u, p.id);
    const res = await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u))
      .send(command('UpdateBrief', { ...SAMPLE_BRIEF, revision: 99 }, { expectedRevision: 1, leaseToken: lease }));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('blocks edits on archived projects until unarchived', async () => {
    const u = await registerUser(h);
    const p = await createProject(h, u);
    const lease = await acquireLease(h, u, p.id);
    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(command('ArchiveProject', {}, { expectedRevision: 1, leaseToken: lease })).expect(200);
    const blocked = await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u))
      .send(command('UpdateBrief', SAMPLE_BRIEF, { expectedRevision: 2, leaseToken: lease }));
    expect(blocked.body.error.code).toBe('PROJECT_ARCHIVED');
    const hidden = await h.http().get('/v1/projects').set(auth(u)).expect(200);
    expect(hidden.body.map((x: { id: string }) => x.id)).not.toContain(p.id);
    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(command('UnarchiveProject', {}, { expectedRevision: 2, leaseToken: lease })).expect(200);
  });

  it('does not let users impersonate agents', async () => {
    const u = await registerUser(h);
    const p = await createProject(h, u);
    const lease = await acquireLease(h, u, p.id);
    const res = await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command(
        'RecordBriefInterpretation',
        {
          agentRunId: randomUUID(),
          briefVersion: 1,
          interpretation: { summary: 's', objective: 'o', audience: 'a', tone: [], keyElements: [], constraints: [], openQuestions: [] },
          directions: [{ title: 't', summary: 's', visualStyle: '', mood: '', palette: [], composition: '', promptSeed: 'p', rationaleSummary: '' }],
        },
        { expectedRevision: 1, leaseToken: lease },
      ),
    );
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACTOR_NOT_ALLOWED');
  });
});

describe('organisations and roles', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(() => h.close());

  it('lets organisation roles grant exactly their catalogue permissions', async () => {
    const owner = await registerUser(h);
    const viewer = await registerUser(h);
    const org = await h.http().post('/v1/organizations').set(auth(owner)).send({ name: 'Studio Lagos' }).expect(201);
    expect(org.body.roleKey).toBe('OWNER');

    const p = await h.http().post('/v1/projects').set(auth(owner))
      .send({ name: 'Org project', owner: { type: 'ORGANIZATION', organizationId: org.body.id }, idempotencyKey: randomUUID() })
      .expect(201);
    expect(p.body.owner.type).toBe('ORGANIZATION');

    // Invitations are a later milestone; add the membership directly to test role enforcement.
    const viewerRole = await h.prisma.organizationRole.findFirstOrThrow({ where: { organizationId: null, key: 'VIEWER' } });
    await h.prisma.organizationMembership.create({ data: { organizationId: org.body.id, userId: viewer.id, roleId: viewerRole.id } });

    const seen = await h.http().get(`/v1/projects/${p.body.id}`).set(auth(viewer)).expect(200);
    expect(seen.body.permissions).toEqual(expect.arrayContaining(['project.view', 'asset.download']));
    expect(seen.body.permissions).not.toContain('project.edit');
    const lease = await h.http().post(`/v1/projects/${p.body.id}/lease`).set(auth(viewer)).send({ sessionId: randomUUID() });
    expect(lease.status).toBe(403);

    // Viewers cannot charge the organisation's shared pool.
    const accounts = await h.http().get('/v1/billing/accounts').set(auth(viewer)).expect(200);
    expect(accounts.body.every((a: { owner: { type: string } }) => a.owner.type === 'USER')).toBe(true);

    // Leaving revokes access immediately while preserving the project.
    await h.prisma.organizationMembership.update({
      where: { organizationId_userId: { organizationId: org.body.id, userId: viewer.id } },
      data: { status: 'REMOVED', removedAt: new Date() },
    });
    await h.http().get(`/v1/projects/${p.body.id}`).set(auth(viewer)).expect(404);
    await h.http().get(`/v1/projects/${p.body.id}`).set(auth(owner)).expect(200);
  });

  it('enforces exactly-one-owner and the append-only ledger at the database level', async () => {
    const u = await registerUser(h);
    await expect(
      h.prisma.$executeRawUnsafe(`INSERT INTO projects (id, created_by_id, name, updated_at) VALUES (gen_random_uuid(), '${u.id}', 'x', now())`),
    ).rejects.toThrow(/projects_exactly_one_owner/);
    await expect(h.prisma.$executeRawUnsafe(`UPDATE credit_ledger_entries SET amount = amount + 1`)).rejects.toThrow(/append-only/);
    await expect(h.prisma.$executeRawUnsafe(`DELETE FROM credit_ledger_entries`)).rejects.toThrow(/append-only/);
  });
});
