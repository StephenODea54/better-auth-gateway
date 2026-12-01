import type { Permissions, Statements } from "./permissions.ts";

import { can } from "./permissions.ts";

export type Access<S extends Statements<S> = Statements>
  = | { can: <R extends keyof S>(resource: R, action: S[R]) => boolean; permissions: Permissions<S>; roles: string[]; status: "member" }
    | { error: AccessError; status: "error" }
    | { status: "no-access" }
    | { status: "pending" }
    | { status: "signed-out" };

export interface AccessError {
  message?: string;
  status: number;
  statusText: string;
}

export interface AccessResponse<S extends Statements<S> = Statements> {
  application: string;
  permissions: Permissions<S>;
  roles: string[];
}

export interface AccessState<S extends Statements<S>> {
  data: AccessResponse<S> | null;
  error: AccessError | null;
  isPending: boolean;
}

export function toAccess<S extends Statements<S>>({ data, error, isPending }: AccessState<S>): Access<S> {
  if (error?.status === 401) {
    return { status: "signed-out" };
  }

  if (error?.status === 403) {
    return { status: "no-access" };
  }

  if (error) {
    return { error, status: "error" };
  }

  if (isPending || !data) {
    return { status: "pending" };
  }

  const { permissions } = data;

  return {
    can: (resource, action) => can(permissions, resource, action),
    permissions,
    roles: data.roles,
    status: "member",
  };
}
