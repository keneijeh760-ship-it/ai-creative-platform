import { PrismaClient } from '@prisma/client';
import { SYSTEM_ORGANIZATION_ROLES } from '@acp/contracts';
import { loadEnv } from './config/env';
import { MODEL_CATALOG } from './models/model-catalog';

/** Idempotent reference data: plans (no prices), system roles and the model capability registry. */
export async function seedReferenceData(prisma: PrismaClient): Promise<void> {
  const plans = [
    { key: 'free', displayName: 'Free', allowsGeneration: true },
    { key: 'creator', displayName: 'Creator', allowsGeneration: true },
    { key: 'professional', displayName: 'Professional', allowsGeneration: true },
    { key: 'studio', displayName: 'Studio', allowsGeneration: true },
  ];
  for (const plan of plans) {
    await prisma.plan.upsert({ where: { key: plan.key }, create: plan, update: { displayName: plan.displayName } });
  }

  const roleNames: Record<string, string> = { OWNER: 'Owner', ADMIN: 'Admin', EDITOR: 'Editor', VIEWER: 'Viewer' };
  for (const [key, permissions] of Object.entries(SYSTEM_ORGANIZATION_ROLES)) {
    const existing = await prisma.organizationRole.findFirst({ where: { organizationId: null, key } });
    if (existing) {
      await prisma.organizationRole.update({ where: { id: existing.id }, data: { permissions: [...permissions], name: roleNames[key] } });
    } else {
      await prisma.organizationRole.create({ data: { key, name: roleNames[key] ?? key, permissions: [...permissions], isSystem: true } });
    }
  }

  for (const m of MODEL_CATALOG) {
    const data = {
      provider: m.provider,
      displayName: m.displayName,
      description: m.description,
      operations: m.operations,
      aspectRatios: m.aspectRatios,
      maxVariations: m.maxVariations,
      creditWeight: m.creditWeight,
      qualityScore: m.qualityScore,
      reliabilityScore: m.reliabilityScore,
      medianLatencyMs: m.medianLatencyMs,
      isMock: m.isMock,
      verified: m.verified,
      requiresEnv: m.requiresEnv,
    };
    await prisma.aiModel.upsert({ where: { key: m.key }, create: { key: m.key, ...data }, update: data });
  }
}

if (require.main === module) {
  loadEnv();
  const prisma = new PrismaClient();
  seedReferenceData(prisma)
    .then(() => console.warn('Seeded plans, system roles and model registry'))
    .catch((err: unknown) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => void prisma.$disconnect());
}
