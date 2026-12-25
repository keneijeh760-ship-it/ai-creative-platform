import type { User } from '@prisma/client';
import type { MeResponse } from '@acp/contracts';

export function toMe(user: User): MeResponse {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    emailVerified: !!user.emailVerifiedAt,
    workspaceMode: user.workspaceMode,
    autoApproveCreditLimit: user.autoApproveCreditLimit,
    createdAt: user.createdAt.toISOString(),
  };
}
