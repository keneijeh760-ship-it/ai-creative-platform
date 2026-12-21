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

  it('keeps local masters off cloud storage and applies persisted local proposals through the graph', async () => {
    const u = await registerUser(h);
    const p = await createProject(h, u, 'Local-first project');
    const lease = await acquireLease(h, u, p.id);
    const assetId = randomUUID();
    const registered = await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command(
        'RegisterLocalAsset',
        {
          clientAssetId: assetId,
          fileName: 'camera-roll.mp4',
          mimeType: 'video/mp4',
          sizeBytes: 123456,
          kind: 'VIDEO',
          sha256: 'a'.repeat(64),
          width: 1920,
          height: 1080,
          durationSeconds: 12,
          codec: 'h264',
          frameRate: '30/1',
        },
        { expectedRevision: 1, leaseToken: lease },
      ),
    ).expect(200);
    expect(registered.body.result).toMatchObject({ assetId, locality: 'LOCAL_ONLY' });
    const stored = await h.prisma.asset.findUniqueOrThrow({ where: { id: assetId } });
    expect(stored).toMatchObject({ source: 'LOCAL_IMPORT', locality: 'LOCAL_ONLY', bucket: null, objectKey: null, countsTowardQuota: false });

    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command(
        'SyncMediaIndex',
        {
          assetId,
          index: {
            version: 1,
            assetId,
            durationSeconds: 12,
            width: 1920,
            height: 1080,
            frameRate: '30/1',
            codec: 'h264',
            silenceRanges: [],
            keepRanges: [{ startSeconds: 0, endSeconds: 12 }],
            frames: [{ timeSeconds: 1, frameKey: `frame/${assetId}/0001.jpg` }],
            indexedAt: new Date().toISOString(),
            isMockTranscript: true,
          },
        },
        { expectedRevision: 2, leaseToken: lease },
      ),
    ).expect(200);

    const saved = await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command(
        'PersistLocalEditProposal',
        {
          instruction: 'Use the opening five seconds',
          proposal: {
            rationaleSummary: 'Use the strongest opening segment.',
            actions: [{
              type: 'InsertClipSegment',
              assetId,
              trackKind: 'VIDEO',
              start: { numerator: 0, denominator: 1 },
              inPoint: { numerator: 0, denominator: 1 },
              outPoint: { numerator: 5, denominator: 1 },
            }],
          },
          toolTrace: [{ tool: 'inspect_clip_frames', detail: 'Inspected opening frames locally' }],
          director: {
            mode: 'mock',
            provider: 'local-device',
            modelKey: 'local-deterministic-mock',
            isMock: true,
            fallbackReason: null,
            inspectCalls: 1,
            inspectedFrames: 3,
            egressBytes: 0,
          },
        },
        { expectedRevision: 3, leaseToken: lease },
      ),
    ).expect(200);
    const runId = saved.body.result.agentRunId as string;
    const applied = await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command('ApplyEditProposal', { agentRunId: runId }, { expectedRevision: 4, leaseToken: lease, confirmed: true }),
    ).expect(200);
    expect(applied.body).toMatchObject({ revision: 5, result: { applied: ['InsertClipSegment'] } });
    expect(await h.prisma.clip.count({ where: { assetId } })).toBe(1);

    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command('UndoOperation', { operationId: applied.body.operationId }, { expectedRevision: 5, leaseToken: lease, confirmed: true }),
    ).expect(200);
    expect(await h.prisma.clip.count({ where: { assetId } })).toBe(0);
  });

  it('ripple deletes across clip boundaries, closes the gap, and remains undoable', async () => {
    const u = await registerUser(h);
    const p = await createProject(h, u);
    const lease = await acquireLease(h, u, p.id);
    const assetId = randomUUID();
    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command(
        'RegisterLocalAsset',
        {
          clientAssetId: assetId,
          fileName: 'ripple-source.mp4',
          mimeType: 'video/mp4',
          sizeBytes: 123456,
          kind: 'VIDEO',
          sha256: 'b'.repeat(64),
          width: 1920,
          height: 1080,
          durationSeconds: 12,
          codec: 'h264',
          frameRate: '30/1',
        },
        { expectedRevision: 1, leaseToken: lease },
      ),
    ).expect(200);
    for (let i = 0; i < 3; i++) {
      await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
        command(
          'AddClip',
          {
            assetId,
            trackKind: 'VIDEO',
            start: { numerator: i * 4, denominator: 1 },
            duration: { numerator: 4, denominator: 1 },
          },
          { expectedRevision: 2 + i, leaseToken: lease },
        ),
      ).expect(200);
    }
    const track = await h.prisma.track.findFirstOrThrow({ where: { composition: { projectId: p.id }, kind: 'VIDEO' } });
    const rippled = await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command(
        'RippleDeleteRange',
        {
          trackId: track.id,
          start: { numerator: 3, denominator: 1 },
          duration: { numerator: 4, denominator: 1 },
        },
        { expectedRevision: 5, leaseToken: lease },
      ),
    ).expect(200);
    const clips = await h.prisma.clip.findMany({ where: { trackId: track.id }, orderBy: { startNumerator: 'asc' } });
    expect(clips.map((clip) => ({
      start: clip.startNumerator / clip.startDenominator,
      duration: clip.durationNumerator / clip.durationDenominator,
      inPoint: clip.inPointNumerator / clip.inPointDenominator,
    }))).toEqual([
      { start: 0, duration: 3, inPoint: 0 },
      { start: 3, duration: 1, inPoint: 3 },
      { start: 4, duration: 4, inPoint: 0 },
    ]);

    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command('UndoOperation', { operationId: rippled.body.operationId }, { expectedRevision: 6, leaseToken: lease, confirmed: true }),
    ).expect(200);
    const restored = await h.prisma.clip.findMany({ where: { trackId: track.id }, orderBy: { startNumerator: 'asc' } });
    expect(restored.map((clip) => ({
      start: clip.startNumerator / clip.startDenominator,
      duration: clip.durationNumerator / clip.durationDenominator,
      inPoint: clip.inPointNumerator / clip.inPointDenominator,
    }))).toEqual([
      { start: 0, duration: 4, inPoint: 0 },
      { start: 4, duration: 4, inPoint: 0 },
      { start: 8, duration: 4, inPoint: 0 },
    ]);
  });

  it('links A/V on demand and applies undoable J-cut and L-cut offsets', async () => {
    const u = await registerUser(h);
    const p = await createProject(h, u);
    const lease = await acquireLease(h, u, p.id);
    const assetId = randomUUID();
    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command(
        'RegisterLocalAsset',
        {
          clientAssetId: assetId,
          fileName: 'jl-source.mp4',
          mimeType: 'video/mp4',
          sizeBytes: 234567,
          kind: 'VIDEO',
          sha256: 'c'.repeat(64),
          width: 1920,
          height: 1080,
          durationSeconds: 10,
          codec: 'h264',
          frameRate: '30/1',
        },
        { expectedRevision: 1, leaseToken: lease },
      ),
    ).expect(200);
    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command(
        'AddClip',
        {
          assetId,
          trackKind: 'VIDEO',
          start: { numerator: 2, denominator: 1 },
          duration: { numerator: 4, denominator: 1 },
          inPoint: { numerator: 1, denominator: 1 },
        },
        { expectedRevision: 2, leaseToken: lease },
      ),
    ).expect(200);
    const video = await h.prisma.clip.findFirstOrThrow({
      where: { track: { composition: { projectId: p.id }, role: 'PRIMARY_VIDEO' } },
    });
    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command(
        'SetJCut',
        { clipId: video.id, lead: { numerator: 400, denominator: 1000 } },
        { expectedRevision: 3, leaseToken: lease },
      ),
    ).expect(200);
    const linked = await h.prisma.clip.findFirstOrThrow({ where: { id: video.id } });
    expect(linked.linkedClipId).toBeTruthy();
    const audio = await h.prisma.clip.findFirstOrThrow({ where: { id: linked.linkedClipId! } });
    expect(audio.startNumerator / audio.startDenominator).toBeCloseTo(1.6, 5);
    expect(audio.durationNumerator / audio.durationDenominator).toBeCloseTo(4.4, 5);
    expect(audio.inPointNumerator / audio.inPointDenominator).toBeCloseTo(0.6, 5);

    const lcut = await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command(
        'SetLCut',
        { clipId: video.id, lag: { numerator: 500, denominator: 1000 } },
        { expectedRevision: 4, leaseToken: lease },
      ),
    ).expect(200);
    const lagged = await h.prisma.clip.findFirstOrThrow({ where: { id: audio.id } });
    expect(lagged.startNumerator / lagged.startDenominator).toBe(2);
    expect(lagged.durationNumerator / lagged.durationDenominator).toBeCloseTo(4.5, 5);
    expect(lagged.inPointNumerator / lagged.inPointDenominator).toBe(1);

    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command('UndoOperation', { operationId: lcut.body.operationId }, { expectedRevision: 5, leaseToken: lease, confirmed: true }),
    ).expect(200);
    const restored = await h.prisma.clip.findFirstOrThrow({ where: { id: audio.id } });
    expect(restored.startNumerator / restored.startDenominator).toBeCloseTo(1.6, 5);
    expect(restored.durationNumerator / restored.durationDenominator).toBeCloseTo(4.4, 5);
  });

  it('applies an undoable punch-in primitive onto clip effects', async () => {
    const u = await registerUser(h);
    const p = await createProject(h, u);
    const lease = await acquireLease(h, u, p.id);
    const assetId = randomUUID();
    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command(
        'RegisterLocalAsset',
        {
          clientAssetId: assetId,
          fileName: 'punch.mp4',
          mimeType: 'video/mp4',
          sizeBytes: 111111,
          kind: 'VIDEO',
          sha256: 'd'.repeat(64),
          width: 1920,
          height: 1080,
          durationSeconds: 6,
          codec: 'h264',
          frameRate: '30/1',
        },
        { expectedRevision: 1, leaseToken: lease },
      ),
    ).expect(200);
    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command(
        'AddClip',
        { assetId, trackKind: 'VIDEO', duration: { numerator: 4, denominator: 1 } },
        { expectedRevision: 2, leaseToken: lease },
      ),
    ).expect(200);
    const clip = await h.prisma.clip.findFirstOrThrow({
      where: { track: { composition: { projectId: p.id }, role: 'PRIMARY_VIDEO' } },
    });
    const punched = await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command(
        'ApplyPrimitive',
        { name: 'punch_in', clipId: clip.id, params: { scale: 1.5, x: 0.4, y: 0.6 } },
        { expectedRevision: 3, leaseToken: lease },
      ),
    ).expect(200);
    const withEffects = await h.prisma.clip.findFirstOrThrow({ where: { id: clip.id } });
    expect(withEffects.effects).toEqual({ transform: { scale: 1.5, x: 0.4, y: 0.6 } });

    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command('UndoOperation', { operationId: punched.body.operationId }, { expectedRevision: 4, leaseToken: lease, confirmed: true }),
    ).expect(200);
    const cleared = await h.prisma.clip.findFirstOrThrow({ where: { id: clip.id } });
    expect(cleared.effects).toBeNull();
  });

  it('applies an undoable captions primitive with mock cue timings', async () => {
    const u = await registerUser(h);
    const p = await createProject(h, u);
    const lease = await acquireLease(h, u, p.id);
    const assetId = randomUUID();
    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command(
        'RegisterLocalAsset',
        {
          clientAssetId: assetId,
          fileName: 'captions.mp4',
          mimeType: 'video/mp4',
          sizeBytes: 222222,
          kind: 'VIDEO',
          sha256: 'e'.repeat(64),
          width: 1920,
          height: 1080,
          durationSeconds: 8,
          codec: 'h264',
          frameRate: '30/1',
        },
        { expectedRevision: 1, leaseToken: lease },
      ),
    ).expect(200);
    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command(
        'AddClip',
        { assetId, trackKind: 'VIDEO', duration: { numerator: 4, denominator: 1 } },
        { expectedRevision: 2, leaseToken: lease },
      ),
    ).expect(200);
    const clip = await h.prisma.clip.findFirstOrThrow({
      where: { track: { composition: { projectId: p.id }, role: 'PRIMARY_VIDEO' } },
    });
    const captioned = await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command(
        'ApplyPrimitive',
        { name: 'captions', clipId: clip.id, params: { preset: 'clean_lower' } },
        { expectedRevision: 3, leaseToken: lease },
      ),
    ).expect(200);
    const withCaptions = await h.prisma.clip.findFirstOrThrow({ where: { id: clip.id } });
    const effects = withCaptions.effects as { captions?: { preset: string; cues: unknown[] } };
    expect(effects.captions?.preset).toBe('clean_lower');
    expect(effects.captions?.cues.length).toBeGreaterThan(0);

    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command('UndoOperation', { operationId: captioned.body.operationId }, { expectedRevision: 4, leaseToken: lease, confirmed: true }),
    ).expect(200);
    const cleared = await h.prisma.clip.findFirstOrThrow({ where: { id: clip.id } });
    expect(cleared.effects).toBeNull();
  });

  it('applies duck-under-B-roll onto the primary audio clip', async () => {
    const u = await registerUser(h);
    const p = await createProject(h, u);
    const lease = await acquireLease(h, u, p.id);
    const videoId = randomUUID();
    const audioId = randomUUID();
    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command(
        'RegisterLocalAsset',
        {
          clientAssetId: videoId,
          fileName: 'duck-v.mp4',
          mimeType: 'video/mp4',
          sizeBytes: 333333,
          kind: 'VIDEO',
          sha256: 'f'.repeat(64),
          width: 1920,
          height: 1080,
          durationSeconds: 8,
          codec: 'h264',
          frameRate: '30/1',
        },
        { expectedRevision: 1, leaseToken: lease },
      ),
    ).expect(200);
    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command(
        'RegisterLocalAsset',
        {
          clientAssetId: audioId,
          fileName: 'duck-a.mp3',
          mimeType: 'audio/mpeg',
          sizeBytes: 44444,
          kind: 'AUDIO',
          sha256: '1'.repeat(64),
          width: null,
          height: null,
          durationSeconds: 8,
          codec: 'mp3',
          frameRate: null,
        },
        { expectedRevision: 2, leaseToken: lease },
      ),
    ).expect(200);
    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command(
        'AddClip',
        { assetId: videoId, trackKind: 'VIDEO', duration: { numerator: 4, denominator: 1 } },
        { expectedRevision: 3, leaseToken: lease },
      ),
    ).expect(200);
    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command(
        'AddClip',
        { assetId: audioId, trackKind: 'AUDIO', trackRole: 'PRIMARY_AUDIO', duration: { numerator: 4, denominator: 1 } },
        { expectedRevision: 4, leaseToken: lease },
      ),
    ).expect(200);
    const video = await h.prisma.clip.findFirstOrThrow({
      where: { track: { composition: { projectId: p.id }, role: 'PRIMARY_VIDEO' } },
    });
    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command(
        'ApplyPrimitive',
        { name: 'duck', clipId: video.id, params: { gainDb: -12 } },
        { expectedRevision: 5, leaseToken: lease },
      ),
    ).expect(200);
    const audio = await h.prisma.clip.findFirstOrThrow({
      where: { track: { composition: { projectId: p.id }, role: 'PRIMARY_AUDIO' } },
    });
    expect(audio.effects).toEqual({ audio: { duckUnderBrollDb: -12 } });
  });

  it('applies reframe and color primitives onto clip effects', async () => {
    const u = await registerUser(h);
    const p = await createProject(h, u);
    const lease = await acquireLease(h, u, p.id);
    const assetId = randomUUID();
    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command(
        'RegisterLocalAsset',
        {
          clientAssetId: assetId,
          fileName: 'grade.mp4',
          mimeType: 'video/mp4',
          sizeBytes: 555555,
          kind: 'VIDEO',
          sha256: '2'.repeat(64),
          width: 1920,
          height: 1080,
          durationSeconds: 5,
          codec: 'h264',
          frameRate: '30/1',
        },
        { expectedRevision: 1, leaseToken: lease },
      ),
    ).expect(200);
    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command(
        'AddClip',
        { assetId, trackKind: 'VIDEO', duration: { numerator: 3, denominator: 1 } },
        { expectedRevision: 2, leaseToken: lease },
      ),
    ).expect(200);
    const clip = await h.prisma.clip.findFirstOrThrow({
      where: { track: { composition: { projectId: p.id }, role: 'PRIMARY_VIDEO' } },
    });
    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command('ApplyPrimitive', { name: 'reframe', clipId: clip.id, params: {} }, { expectedRevision: 3, leaseToken: lease }),
    ).expect(200);
    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u)).send(
      command('ApplyPrimitive', { name: 'color', clipId: clip.id, params: { brightness: 0.05 } }, { expectedRevision: 4, leaseToken: lease }),
    ).expect(200);
    const updated = await h.prisma.clip.findFirstOrThrow({ where: { id: clip.id } });
    const effects = updated.effects as {
      transform?: { scale: number; x: number; y: number };
      color?: { brightness: number; contrast: number; saturation: number };
    };
    expect(effects.transform?.scale).toBe(1.35);
    expect(effects.transform?.x).toBeGreaterThan(0);
    expect(effects.color).toEqual({ brightness: 0.05, contrast: 1.08, saturation: 1.12 });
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
