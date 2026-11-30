import { eq, sql } from "drizzle-orm";

import type { Tx } from "@/features/access/lib/catalog.ts";

import { env } from "@/config/env.ts";
import { db } from "@/db/clients/db-client.ts";
import { organization, organizationRole, ssoProvider, user } from "@/db/schema/index.ts";
import { readCatalog, writeCatalog } from "@/features/access/lib/catalog.ts";
import { parsePermission, unionPermissions } from "@/features/access/lib/permissions.ts";
import { applicationIssuer, applicationSamlConfig } from "@/features/applications/lib/application-saml.ts";
import { readDefaultRole, withDefaultRole } from "@/features/applications/lib/default-role.ts";
import { enrollSuperAdmins } from "@/features/auth/lib/super-admin.ts";

import type { Seed, SeedApplication } from "./seed-file.ts";

import { SEED_USER } from "./seed-user.ts";

const SEED_LOCK_KEY = 7_364_512_804;

export async function applySeed(seed: Seed) {
  const changes: string[] = [];

  const organizationIds = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${SEED_LOCK_KEY})`);
    await ensureSeedUser(tx);

    const ids: string[] = [];

    for (const application of seed.applications) {
      ids.push(await seedApplication(tx, application, changes));
    }

    return ids;
  });

  for (const organizationId of organizationIds) {
    await enrollSuperAdmins(organizationId);
  }

  return changes;
}

async function ensureSeedUser(tx: Tx) {
  const now = new Date();

  await tx
    .insert(user)
    .values({
      banned: true,
      banReason: "Owns identity providers created from a seed file. Nobody signs in as this account.",
      createdAt: now,
      email: SEED_USER.email,
      emailVerified: false,
      id: SEED_USER.id,
      name: SEED_USER.name,
      updatedAt: now,
    })
    .onConflictDoNothing();
}

async function seedApplication(tx: Tx, application: SeedApplication, changes: string[]) {
  const record = (change: string) => changes.push(`${application.slug}: ${change}`);

  const [existing] = await tx
    .select({
      id: organization.id,
      metadata: organization.metadata,
      name: organization.name,
      origin: organization.origin,
    })
    .from(organization)
    .where(eq(organization.slug, application.slug))
    .limit(1)
    .for("update");

  const organizationId = existing?.id ?? crypto.randomUUID();

  const metadata = application.defaultRole !== undefined
    && readDefaultRole(existing?.metadata) !== application.defaultRole
    ? withDefaultRole(existing?.metadata, application.defaultRole)
    : existing?.metadata ?? null;

  if (!existing) {
    await tx.insert(organization).values({
      createdAt: new Date(),
      id: organizationId,
      metadata,
      name: application.name,
      origin: application.origin,
      slug: application.slug,
    });
    record("created application");
  }
  else if (
    existing.name !== application.name
    || existing.origin !== application.origin
    || existing.metadata !== metadata
  ) {
    await tx
      .update(organization)
      .set({ metadata, name: application.name, origin: application.origin })
      .where(eq(organization.id, organizationId));
    record("updated application");
  }

  await seedProvider(tx, organizationId, application, record);
  await seedResources(tx, organizationId, application, record);
  await seedRoles(tx, organizationId, application, record);

  return organizationId;
}

async function seedProvider(
  tx: Tx,
  organizationId: string,
  application: SeedApplication,
  record: (change: string) => void,
) {
  const issuer = applicationIssuer(application.slug);
  const domain = application.saml.domain ?? env.SSO_EMAIL_DOMAIN;
  const samlConfig = JSON.stringify({
    issuer,
    ...applicationSamlConfig({
      attributes: application.saml.attributes,
      certificate: application.saml.certificate,
      entityId: application.saml.entityId,
      entryPoint: application.saml.entryPoint,
      origin: application.origin,
    }),
  });

  const [provider] = await tx
    .select({
      domain: ssoProvider.domain,
      domainVerified: ssoProvider.domainVerified,
      id: ssoProvider.id,
      issuer: ssoProvider.issuer,
      samlConfig: ssoProvider.samlConfig,
    })
    .from(ssoProvider)
    .where(eq(ssoProvider.organizationId, organizationId))
    .limit(1)
    .for("update");

  if (!provider) {
    await tx.insert(ssoProvider).values({
      domain,
      domainVerified: true,
      id: crypto.randomUUID(),
      issuer,
      organizationId,
      providerId: application.slug,
      samlConfig,
      userId: SEED_USER.id,
    });
    record("created identity provider");
    return;
  }

  if (
    provider.domain === domain
    && provider.domainVerified
    && provider.issuer === issuer
    && provider.samlConfig === samlConfig
  ) {
    return;
  }

  await tx
    .update(ssoProvider)
    .set({ domain, domainVerified: true, issuer, samlConfig })
    .where(eq(ssoProvider.id, provider.id));
  record("updated identity provider");
}

async function seedResources(
  tx: Tx,
  organizationId: string,
  application: SeedApplication,
  record: (change: string) => void,
) {
  const { catalog, row } = await readCatalog(tx, organizationId, { forUpdate: true });
  const merged = unionPermissions(catalog, application.resources);

  if (JSON.stringify(merged) === JSON.stringify(unionPermissions(catalog))) {
    return;
  }

  await writeCatalog(tx, organizationId, row, merged);
  record("updated resources");
}

async function seedRoles(
  tx: Tx,
  organizationId: string,
  application: SeedApplication,
  record: (change: string) => void,
) {
  const rows = await tx
    .select({ id: organizationRole.id, permission: organizationRole.permission, role: organizationRole.role })
    .from(organizationRole)
    .where(eq(organizationRole.organizationId, organizationId))
    .for("update");

  const byRole = new Map(rows.map(row => [row.role, row]));

  for (const [role, grants] of Object.entries(application.roles)) {
    const row = byRole.get(role);
    const current = row ? parsePermission(row.permission) : {};
    const permission = JSON.stringify(unionPermissions(current, grants));

    if (!row) {
      await tx.insert(organizationRole).values({
        createdAt: new Date(),
        id: crypto.randomUUID(),
        organizationId,
        permission,
        role,
      });
      record(`created role ${role}`);
      continue;
    }

    if (permission === JSON.stringify(unionPermissions(current))) {
      continue;
    }

    await tx
      .update(organizationRole)
      .set({ permission })
      .where(eq(organizationRole.id, row.id));
    record(`updated role ${role}`);
  }
}
