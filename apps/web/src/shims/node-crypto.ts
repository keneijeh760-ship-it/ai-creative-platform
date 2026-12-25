/** The part of `node:crypto` the shared stores and planner use in the browser. */
export const randomUUID = (): string => crypto.randomUUID();

export function createHash(): never {
  throw new Error('createHash is not available in the browser');
}
