import { z } from 'zod';

const PRIVATE_PAYLOAD_PATTERN =
  /(?:[a-zA-Z]:\\|\/Users\/|\/home\/|file:\/\/|data:image\/|base64,|absolutePath)/i;

export const DirectorMode = z.enum(['mock', 'vision']);
export type DirectorMode = z.infer<typeof DirectorMode>;

export const DirectorToolTraceEntry = z
  .object({
    tool: z.string().trim().min(1).max(100),
    detail: z
      .string()
      .trim()
      .max(1000)
      .refine((value) => !PRIVATE_PAYLOAD_PATTERN.test(value), 'Tool traces cannot contain local paths or image payloads'),
  })
  .strict();
export type DirectorToolTraceEntry = z.infer<typeof DirectorToolTraceEntry>;

export const LocalDirectorMetadata = z
  .object({
    mode: DirectorMode,
    provider: z.string().trim().min(1).max(100),
    modelKey: z.string().trim().min(1).max(200),
    isMock: z.boolean(),
    fallbackReason: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .refine((value) => !PRIVATE_PAYLOAD_PATTERN.test(value), 'Fallback reason cannot contain private device data')
      .nullable()
      .default(null),
    inspectCalls: z.number().int().nonnegative().max(8),
    inspectedFrames: z.number().int().nonnegative().max(64),
    egressBytes: z.number().int().nonnegative().max(4_000_000),
  })
  .strict();
export type LocalDirectorMetadata = z.infer<typeof LocalDirectorMetadata>;

export function containsPrivateMediaPayload(value: unknown): boolean {
  if (typeof value === 'string') return PRIVATE_PAYLOAD_PATTERN.test(value);
  if (Array.isArray(value)) return value.some(containsPrivateMediaPayload);
  if (value && typeof value === 'object') {
    return Object.entries(value).some(
      ([key, nested]) => PRIVATE_PAYLOAD_PATTERN.test(key) || containsPrivateMediaPayload(nested),
    );
  }
  return false;
}
