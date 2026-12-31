import base from './vite.config';
// Test build only: an empty stand-in for a panel that another agent has not written yet.
const standIn = { name: 'stand-in', enforce: 'pre', async resolveId(this: any, id: string, from: string) {
  if (!id.endsWith('/TemplateShelf')) return null;
  return (await this.resolve(id, from, { skipSelf: true })) ?? '\0stand-in';
}, load: (id: string) => (id === '\0stand-in' ? 'export const TemplateShelf = () => null;' : null) };
export default { ...base, plugins: [standIn, ...(base as any).plugins] };
