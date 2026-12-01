import { and, eq } from "drizzle-orm";

import { db } from "@/db/clients/db-client.ts";
import { member, organizationRole } from "@/db/schema/index.ts";
import { mergePermissions, parsePermission } from "@/features/access/lib/permissions.ts";
import { splitRoles, SUPER_ADMIN_MEMBER_MARKER } from "@/features/auth/lib/super-admin.ts";

export async function readMemberAccess(organizationId: string, userId: string) {
  const [membership] = await db
    .select({ role: member.role })
    .from(member)
    .where(and(
      eq(member.organizationId, organizationId),
      eq(member.userId, userId),
    ))
    .limit(1);

  if (!membership) {
    return undefined;
  }

  const roles = splitRoles(membership.role).filter(role => role !== SUPER_ADMIN_MEMBER_MARKER).sort();

  const rows = await db
    .select({ permission: organizationRole.permission, role: organizationRole.role })
    .from(organizationRole)
    .where(eq(organizationRole.organizationId, organizationId));

  const stored = new Map(rows.map(row => [row.role, parsePermission(row.permission)]));

  return { permissions: mergePermissions(roles, stored), roles };
}
