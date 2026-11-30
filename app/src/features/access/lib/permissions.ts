export type PermissionMap = Record<string, string[]>;

export interface VocabularyGroup {
  actions: string[];
  key: string;
}

export function mergePermissions(
  roleNames: string[],
  stored: Map<string, PermissionMap>,
) {
  return unionPermissions(...roleNames.map(name => stored.get(name) ?? {}));
}

export function parsePermission(permission: string): PermissionMap {
  return JSON.parse(permission) as PermissionMap;
}

export function toPairs(permission: PermissionMap) {
  return new Set(
    Object.entries(permission).flatMap(([key, actions]) => actions.map(action => `${key}:${action}`)),
  );
}

export function unionPermissions(...permissions: PermissionMap[]): PermissionMap {
  const merged: Record<string, Set<string>> = {};

  for (const permission of permissions) {
    for (const [key, actions] of Object.entries(permission)) {
      merged[key] = new Set([...(merged[key] ?? []), ...actions]);
    }
  }

  return Object.fromEntries(
    Object.entries(merged)
      .map(([key, actions]) => [key, [...actions].sort()] as const)
      .sort(([a], [b]) => a.localeCompare(b)),
  );
}
