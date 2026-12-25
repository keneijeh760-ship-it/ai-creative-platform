/** POSIX paths for the virtual project file system. */
export const sep = '/';

export function resolve(...parts: string[]): string {
  const out: string[] = [];
  for (const segment of parts.join('/').split('/')) {
    if (segment === '..') out.pop();
    else if (segment && segment !== '.') out.push(segment);
  }
  return `/${out.join('/')}`;
}

export const join = resolve;
