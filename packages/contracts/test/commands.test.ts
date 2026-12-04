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

  it('defaults envelope fields', () => {
    const env = CommandEnvelope.parse({ type: 'ArchiveProject', idempotencyKey: 'abcdefgh', expectedRevision: 3, payload: {} });
    expect(env.version).toBe(1);
    expect(env.confirmed).toBe(false);
    expect(env.leaseToken).toBeNull();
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
