export const queryKeys = {
  projects: ['projects'] as const,
  project: (id: string) => ['project', id] as const,
  operations: (id: string) => ['operations', id] as const,
  billing: ['billing'] as const,
  models: ['models'] as const,
  organizations: ['organizations'] as const,
  speechStatus: ['speech-status'] as const,
  localProjects: ['local-projects'] as const,
  localProject: (id: string) => ['local-project', id] as const,
  localProjectContent: (id: string) => ['local-project-content', id] as const,
  localProjectMedia: (id: string) => ['local-project-media', id] as const,
  localProjectHistory: (id: string) => ['local-project-history', id] as const,
};
