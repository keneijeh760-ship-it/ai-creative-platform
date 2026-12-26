/** The shared stores get their file system injected. Reaching this one means a call slipped past it. */
export const promises: Record<string, () => Promise<never>> = new Proxy(
  {},
  {
    get: (_target, name) => () =>
      Promise.reject(new Error(`node:fs ${String(name)} is not available in the browser`)),
  },
);
