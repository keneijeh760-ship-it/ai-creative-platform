/**
 * Fixed permission catalogue. Custom organisation roles may only combine entries from this list.
 */
export const PROJECT_PERMISSIONS = [
  'project.view',
  'project.comment',
  'project.edit',
  'project.manage',
  'project.generate',
  'asset.download',
  'asset.delete',
] as const;

export const ORGANIZATION_PERMISSIONS = [
  'org.view',
  'org.members.manage',
  'org.roles.manage',
  'org.projects.create',
  'org.billing.view',
  'org.billing.use',
] as const;

export const PERMISSION_CATALOGUE = [...PROJECT_PERMISSIONS, ...ORGANIZATION_PERMISSIONS] as const;

export type ProjectPermission = (typeof PROJECT_PERMISSIONS)[number];
export type OrganizationPermission = (typeof ORGANIZATION_PERMISSIONS)[number];
export type Permission = (typeof PERMISSION_CATALOGUE)[number];

export function isPermission(value: string): value is Permission {
  return (PERMISSION_CATALOGUE as readonly string[]).includes(value);
}

export const SYSTEM_ORGANIZATION_ROLES: Record<'OWNER' | 'ADMIN' | 'EDITOR' | 'VIEWER', readonly Permission[]> = {
  OWNER: PERMISSION_CATALOGUE,
  ADMIN: PERMISSION_CATALOGUE,
  EDITOR: [
    'org.view',
    'org.projects.create',
    'org.billing.use',
    'project.view',
    'project.comment',
    'project.edit',
    'project.generate',
    'asset.download',
    'asset.delete',
  ],
  VIEWER: ['org.view', 'project.view', 'asset.download'],
};

export type ProjectShareRole = 'VIEWER' | 'COMMENTER' | 'EDITOR' | 'OWNER';

export const PROJECT_SHARE_ROLE_PERMISSIONS: Record<ProjectShareRole, readonly ProjectPermission[]> = {
  VIEWER: ['project.view', 'asset.download'],
  COMMENTER: ['project.view', 'project.comment', 'asset.download'],
  EDITOR: [
    'project.view',
    'project.comment',
    'project.edit',
    'project.generate',
    'asset.download',
    'asset.delete',
  ],
  OWNER: PROJECT_PERMISSIONS,
};
