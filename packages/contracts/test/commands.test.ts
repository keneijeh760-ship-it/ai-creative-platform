import { describe, expect, it } from 'vitest';
import { CommandEnvelope, CommandPayloads, PROJECT_SHARE_ROLE_PERMISSIONS, SYSTEM_ORGANIZATION_ROLES, isPermission } from '../src';

describe('command payloads', () => {
  it('requires a model key for manual selection', () => {
    const result = CommandPayloads.GenerateImage.safeParse({
      prompt: 'a lighthouse',
      aspectRatio: '1:1',
      variations: 2,
      model: { mode: 'MANUAL', modelKey: null, locked: false },
    });
    expect(result.success).toBe(false);
  });

  it('applies defaults for automatic selection', () => {
    const parsed = CommandPayloads.GenerateImage.parse({
      prompt: 'a lighthouse',
      aspectRatio: '16:9',
      variations: 1,
      model: { mode: 'AUTO' },
    });
    expect(parsed.model.locked).toBe(false);
    expect(parsed.billingAccountId).toBeNull();
    expect(parsed.negativePrompt).toBeNull();
  });

  it('rejects unknown fields so clients cannot smuggle state', () => {
    const result = CommandPayloads.ApproveCreativeDirection.safeParse({
      directionId: '6f1c6a3e-3f43-4c43-9f0f-0f2d4a2f9a11',
      status: 'APPROVED',
    });
    expect(result.success).toBe(false);
  });

  it('rejects variation counts outside the supported range', () => {
    for (const variations of [0, 5]) {
      const result = CommandPayloads.GenerateImage.safeParse({
        prompt: 'x',
        aspectRatio: '1:1',
        variations,
        model: { mode: 'AUTO' },
      });
      expect(result.success).toBe(false);
    }
  });

  it('accepts punch-in ApplyPrimitive payloads', () => {
    expect(CommandPayloads.ApplyPrimitive.safeParse({
      name: 'punch_in',
      clipId: '6f1c6a3e-3f43-4c43-9f0f-0f2d4a2f9a11',
      params: { scale: 1.25 },
    }).success).toBe(true);
    expect(CommandPayloads.ApplyPrimitive.safeParse({
      name: 'punch_in',
      clipId: '6f1c6a3e-3f43-4c43-9f0f-0f2d4a2f9a11',
      params: { scale: 0.5 },
    }).success).toBe(false);
  });

  it('requires positive J-cut lead and L-cut lag', () => {
    const clipId = '6f1c6a3e-3f43-4c43-9f0f-0f2d4a2f9a11';
    expect(CommandPayloads.SetJCut.safeParse({
      clipId,
      lead: { numerator: 400, denominator: 1000 },
    }).success).toBe(true);
    expect(CommandPayloads.SetJCut.safeParse({
      clipId,
      lead: { numerator: 0, denominator: 1 },
    }).success).toBe(false);
    expect(CommandPayloads.SetLCut.safeParse({
      clipId,
      lag: { numerator: 400, denominator: 1000 },
    }).success).toBe(true);
    expect(CommandPayloads.SetLCut.safeParse({
      clipId,
      lag: { numerator: 0, denominator: 1 },
    }).success).toBe(false);
  });

  it('requires a positive ripple-delete duration', () => {
    const base = {
      trackId: '6f1c6a3e-3f43-4c43-9f0f-0f2d4a2f9a11',
      start: { numerator: 1, denominator: 1 },
    };
    expect(CommandPayloads.RippleDeleteRange.safeParse({
      ...base,
      duration: { numerator: 2, denominator: 1 },
    }).success).toBe(true);
    expect(CommandPayloads.RippleDeleteRange.safeParse({
      ...base,
      duration: { numerator: 0, denominator: 1 },
    }).success).toBe(false);
  });

  it('defaults envelope fields', () => {
    const env = CommandEnvelope.parse({ type: 'ArchiveProject', idempotencyKey: 'abcdefgh', expectedRevision: 3, payload: {} });
    expect(env.version).toBe(1);
    expect(env.confirmed).toBe(false);
    expect(env.leaseToken).toBeNull();
  });

  it('rejects private paths and image payloads in persisted director traces', () => {
    const base = {
      instruction: 'Tighten the opening',
      proposal: {
        rationaleSummary: 'Use a concise opening.',
        actions: [{
          type: 'AddClip' as const,
          assetId: '6f1c6a3e-3f43-4c43-9f0f-0f2d4a2f9a11',
          trackKind: 'VIDEO' as const,
        }],
      },
      director: {
        mode: 'vision' as const,
        provider: 'gateway',
        modelKey: 'anthropic/claude-opus-5.5',
        isMock: false,
        fallbackReason: null,
        inspectCalls: 1,
        inspectedFrames: 3,
        egressBytes: 1200,
      },
    };
    expect(CommandPayloads.PersistLocalEditProposal.safeParse({
      ...base,
      toolTrace: [{ tool: 'inspect_clip_frames', detail: 'C:\\Users\\person\\private.jpg' }],
    }).success).toBe(false);
    expect(CommandPayloads.PersistLocalEditProposal.safeParse({
      ...base,
      toolTrace: [{ tool: 'inspect_clip_frames', detail: 'data:image/jpeg;base64,abc' }],
    }).success).toBe(false);
    expect(CommandPayloads.PersistLocalEditProposal.safeParse({
      ...base,
      toolTrace: [{ tool: 'inspect_clip_frames', detail: '3 bounded frames' }],
    }).success).toBe(true);
  });
});

describe('permission catalogue', () => {
  it('system and share roles only reference catalogue permissions', () => {
    const all = [...Object.values(SYSTEM_ORGANIZATION_ROLES), ...Object.values(PROJECT_SHARE_ROLE_PERMISSIONS)].flat();
    for (const p of all) expect(isPermission(p)).toBe(true);
  });

  it('viewers cannot edit or generate', () => {
    expect(SYSTEM_ORGANIZATION_ROLES.VIEWER).not.toContain('project.edit');
    expect(PROJECT_SHARE_ROLE_PERMISSIONS.VIEWER).not.toContain('project.generate');
  });
});
