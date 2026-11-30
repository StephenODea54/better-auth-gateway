import { and, eq } from "drizzle-orm";

import { db } from "@/db/clients/db-client.ts";
import { organization, organizationRole } from "@/db/schema/index.ts";

export const BUILT_IN_DEFAULT_ROLES = ["admin", "member"] as const;

const FALLBACK_ROLE = "member";

export async function defaultRoleFor(organizationId: null | string | undefined) {
  if (!organizationId) {
    return FALLBACK_ROLE;
  }

  const [application] = await db
    .select({ metadata: organization.metadata })
    .from(organization)
    .where(eq(organization.id, organizationId))
    .limit(1);

  const role = readDefaultRole(application?.metadata);

  if (!role) {
    return FALLBACK_ROLE;
  }

  if ((BUILT_IN_DEFAULT_ROLES as readonly string[]).includes(role)) {
    return role;
  }

  const [defined] = await db
    .select({ id: organizationRole.id })
    .from(organizationRole)
    .where(and(
      eq(organizationRole.organizationId, organizationId),
      eq(organizationRole.role, role),
    ))
    .limit(1);

  return defined ? role : FALLBACK_ROLE;
}

export function readDefaultRole(metadata: null | string | undefined) {
  const role = parseMetadata(metadata).defaultRole;

  return typeof role === "string" && role.length > 0 ? role : undefined;
}

export function withDefaultRole(metadata: null | string | undefined, role: string) {
  return JSON.stringify({ ...parseMetadata(metadata), defaultRole: role });
}

function parseMetadata(metadata: null | string | undefined): Record<string, unknown> {
  if (!metadata) {
    return {};
  }

  try {
    const parsed: unknown = JSON.parse(metadata);

    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : {};
  }
  catch {
    return {};
  }
}
