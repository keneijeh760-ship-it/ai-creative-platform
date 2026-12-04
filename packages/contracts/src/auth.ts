import { z } from 'zod';
import { WorkspaceMode } from './enums';

export const Email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ message: 'Enter a valid email address' }))
  .refine((v) => v.length <= 254, 'Email is too long');

export const Password = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(200, 'Password is too long');

export const RegisterRequest = z.object({
  email: Email,
  password: Password,
  displayName: z.string().trim().min(1).max(80),
});
export type RegisterRequest = z.infer<typeof RegisterRequest>;

export const LoginRequest = z.object({
  email: Email,
  password: z.string().min(1).max(200),
});
export type LoginRequest = z.infer<typeof LoginRequest>;

export const RefreshRequest = z.object({
  refreshToken: z.string().min(20).max(200),
});
export type RefreshRequest = z.infer<typeof RefreshRequest>;

export const ResendVerificationRequest = z.object({}).strict();

export const UpdatePreferencesRequest = z
  .object({
    workspaceMode: WorkspaceMode.optional(),
    displayName: z.string().trim().min(1).max(80).optional(),
    /** Generations at or below this credit estimate run without a separate confirmation. */
    autoApproveCreditLimit: z.number().int().min(0).max(1000).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Provide at least one preference');
export type UpdatePreferencesRequest = z.infer<typeof UpdatePreferencesRequest>;

export interface MeResponse {
  id: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  workspaceMode: WorkspaceMode;
  autoApproveCreditLimit: number;
  createdAt: string;
}

export interface AuthTokensResponse {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
  user: MeResponse;
}
