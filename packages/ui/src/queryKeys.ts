export const queryKeys = {
  projects: ['projects'] as const,
  project: (id: string) => ['project', id] as const,
  operations: (id: string) => ['operations', id] as const,
  billing: ['billing'] as const,
  models: ['models'] as const,
  organizations: ['organizations'] as const,
};
